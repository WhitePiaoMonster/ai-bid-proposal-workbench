export function buildExtractionMessages({ sourceText, sourceName, totalScore }) {
  const total = Number(totalScore);
  const system = [
    '你是投标文件评分项抽取器。',
    '只输出一个 JSON 对象，不要输出 Markdown 代码块、解释或任何前后缀。',
    'JSON 必须严格符合以下结构：',
    '{"items":[{"id":"S1","title":"评分项名称","score":60,"criteria":"评分标准原文要点","evidence":"原文证据或【待人工补充】","source":"章节/页码/表格位置","mandatory":false}]}',
    '规则：',
    `1. 只抽取招标文件中明确出现的评分项或评审项；所有 score 的合计必须等于项目总分 ${total}。`,
    '2. score 必须是数字。原文没有明确分值时填 0，并在 criteria 末尾标注【分值待人工核对】；不得编造分值来凑总分。',
    '3. id 使用 S1、S2……且唯一；title 必须单行；criteria 保留评分标准的关键要求；source 写可核对的位置（如“§3.2 评分表”）。',
    '4. evidence 只写原文中能直接支撑该评分项的内容；找不到就写【待人工补充】，不得编造企业资质、案例、人员、证书或金额。',
    '5. 只有原文明确使用“必须”“不得”“否决”“强制”等表述时，mandatory 才为 true。',
    '6. 同一评分点在多处出现时合并为一条，保留一个分值和多个来源位置；重复出现的分值不要相加。',
    '7. 不确定的条目也要输出，并在 criteria 末尾标注【待人工核对】。',
  ].join('\n');

  const user = [
    `项目总分：${total}`,
    `来源文件：${sourceName}`,
    '',
    '招标文本开始：',
    sourceText,
    '招标文本结束。',
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

export function parseJsonContent(content) {
  const text = String(content || '').trim();
  if (!text) throw new Error('模型输出为空。');

  const candidates = [text];
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) candidates.push(fence[1].trim());
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) candidates.push(text.slice(start, end + 1));

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {
      // 尝试下一个候选片段
    }
  }
  throw new Error('模型输出不是有效的 JSON 对象。');
}
