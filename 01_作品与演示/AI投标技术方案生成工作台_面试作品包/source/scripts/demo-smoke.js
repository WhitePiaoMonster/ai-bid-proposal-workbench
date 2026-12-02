#!/usr/bin/env node
/**
 * demo.html 端到端 smoke 测试（纯前端演示，不接真实 API）
 *
 * 覆盖：
 *   1. 抽取确认：分值合计必须为 100、单项分值 0–100、来源/待补充可见
 *   2. 大纲确认：覆盖率按评分权重计算，低于 95% 禁止生成
 *   3. 上游修改：修改抽取后，大纲确认与生成按钮立即失效
 *   4. startRun 自身校验：绕过按钮直接调用 startRun 也不能生成
 *   5. 成功路径、模拟失败路径、失败后重试
 *   6. 重试不能绕过门禁：缺少确认快照的失败项目会回到抽取确认
 *   7. 新控件键盘操作：分值输入、映射复选框、章节按钮、确认/生成按钮
 *
 * 运行（使用 bundled Playwright，不安装依赖）：
 *   $env:NODE_PATH='C:/Users/JCJia/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules'
 *   node scripts/demo-smoke.js
 *
 * 浏览器优先尝试系统 Edge / Chrome，最后才尝试 Playwright 自带 Chromium。
 * 浏览器 profile、截图和结果 JSON 默认写到当前 worktree 根目录下的 .demo-smoke-cache
 * （由脚本所在位置推导，不依赖盘符或外部根路径），可用 DEMO_SMOKE_CACHE 覆盖。
 * 脚本不会发起任何外部网络请求。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

let playwright;
try {
  playwright = require('playwright');
} catch (err) {
  console.error('无法加载 playwright。请设置 NODE_PATH 指向 bundled node_modules，例如：');
  console.error("  $env:NODE_PATH='C:/Users/JCJia/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules'");
  console.error('原始错误：' + err.message);
  process.exit(2);
}

const DEMO = path.resolve(__dirname, '..', '..', 'demo.html');
// 默认放在当前 worktree 根目录，路径由脚本位置推导，避免依赖盘符或猜测其他根路径。
const WORKTREE_ROOT = path.resolve(__dirname, '..', '..', '..');
const CACHE_ROOT = process.env.DEMO_SMOKE_CACHE || path.join(WORKTREE_ROOT, '.demo-smoke-cache');
const checks = [];
let checkNo = 0;
let page;
let context;
let browserName = 'not-launched';

fs.mkdirSync(CACHE_ROOT, { recursive: true });

function pass(name, detail) {
  checkNo += 1;
  checks.push({ name, status: 'PASS', detail: detail || '' });
  console.log('PASS ' + String(checkNo).padStart(2, '0') + ' ' + name + (detail ? ' — ' + detail : ''));
}

function fail(name, detail) {
  checkNo += 1;
  checks.push({ name, status: 'FAIL', detail: detail || '' });
  throw new Error(name + (detail ? ' — ' + detail : ''));
}

function assert(condition, name, detail) {
  if (!condition) fail(name, detail);
  pass(name, detail);
}

async function textOf(selector) {
  return (await page.locator(selector).innerText()).trim();
}

function browserCandidates() {
  const list = [];
  list.push({ name: 'Edge (channel msedge)', options: { channel: 'msedge' } });

  const edgePaths = [
    process.env.EDGE_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ].filter(Boolean);
  for (const executablePath of edgePaths) {
    if (fs.existsSync(executablePath)) list.push({ name: 'Edge (' + executablePath + ')', options: { executablePath } });
  }

  list.push({ name: 'Chrome (channel chrome)', options: { channel: 'chrome' } });
  const chromePaths = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe') : ''
  ].filter(Boolean);
  for (const executablePath of chromePaths) {
    if (fs.existsSync(executablePath)) list.push({ name: 'Chrome (' + executablePath + ')', options: { executablePath } });
  }

  // 最后才尝试 Playwright 自带 Chromium；没有安装就自然失败，不会触发下载。
  list.push({ name: 'Bundled Chromium', options: {} });
  return list;
}

async function launchBrowser() {
  const attempts = [];
  const candidates = browserCandidates();
  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    const profileDir = path.join(CACHE_ROOT, 'profile-' + Date.now() + '-' + i);
    fs.mkdirSync(profileDir, { recursive: true });
    try {
      const browserContext = await playwright.chromium.launchPersistentContext(profileDir, {
        headless: true,
        viewport: { width: 1440, height: 1000 },
        locale: 'zh-CN',
        acceptDownloads: false,
        ...candidate.options,
        args: ['--disable-gpu', '--no-first-run', '--no-default-browser-check'],
        env: Object.fromEntries(Object.entries({
          ...process.env,
          TEMP: CACHE_ROOT,
          TMP: CACHE_ROOT,
          PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1'
        }).filter(([, value]) => value !== undefined)),
        timeout: 30000
      });
      return { context: browserContext, name: candidate.name, profileDir };
    } catch (err) {
      attempts.push(candidate.name + ': ' + String(err.message || err).split('\n')[0]);
    }
  }
  throw new Error('没有可用浏览器。尝试记录：' + attempts.join(' | '));
}

async function fillWizard(name, mode) {
  await page.click('[data-action="new"]');
  await page.fill('[data-field="name"]', name);
  await page.fill('[data-field="buyer"]', '某测试招标单位');
  await page.click('[data-action="wizard-next"]');
  await page.click('[data-action="sample-file"]');
  await page.waitForSelector('.filecard');
  await page.click('[data-action="wizard-next"]');
  await page.waitForSelector('#req');
  await page.click('[data-action="wizard-next"]');
  await page.waitForSelector('[data-action="to-extract"]');
  if (mode) {
    await page.click('[data-action="set-mode"][data-mode="' + mode + '"]');
  }
  await page.click('[data-action="to-extract"]');
  await page.waitForSelector('#extract-total');
}

async function typeScore(itemId, value) {
  const input = page.locator('[data-ex="weight"][data-id="' + itemId + '"]');
  await input.focus();
  await page.keyboard.press('Control+A');
  await page.keyboard.type(String(value));
}

async function main() {
  const launched = await launchBrowser();
  context = launched.context;
  browserName = launched.name;
  page = context.pages()[0] || await context.newPage();
  page.setDefaultTimeout(20000);

  const externalRequests = [];
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push('pageerror: ' + err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !/favicon\.ico/i.test(msg.text())) {
      pageErrors.push('console: ' + msg.text());
    }
  });
  page.on('request', (req) => {
    const url = req.url();
    if (!/^(file|data|blob):/i.test(url)) externalRequests.push(url);
  });

  await context.addInitScript(() => {
    try { localStorage.clear(); } catch (e) { /* file:// 下可能不可用，演示页面会降级 */ }
  });
  await page.goto(pathToFileURL(DEMO).href, { waitUntil: 'load' });

  console.log('浏览器：' + launched.name);
  console.log('缓存目录：' + CACHE_ROOT);
  console.log('页面：' + DEMO);

  const banner = await textOf('.demo-banner');
  assert(/演示模式/.test(banner) && /模拟数据/.test(banner), '页面保留“演示模式 / 模拟数据”标识');

  await fillWizard('E2E 门禁测试项目', 'success');
  assert((await textOf('#extract-total')) === '100 / 100', '抽取默认分值合计为 100');
  assert(await page.locator('#extract-confirm').isEnabled(), '合计 100 时允许确认抽取');
  const sourceValue = await page.locator('[data-ex="source"][data-id="S-06"]').inputValue();
  assert(sourceValue.includes('p.56'), '抽取页显示来源页码', sourceValue);
  assert((await textOf('#pending-list')).includes('待补充'), '抽取页显示“待人工补充”');

  await typeScore('S-01', 25);
  await page.waitForFunction(() => document.querySelector('#extract-confirm').disabled);
  assert((await textOf('#extract-errors')).includes('100'), '分值合计非 100 时提示并阻断确认');
  assert(await page.locator('#extract-confirm').isDisabled(), '分值合计非 100 时确认按钮禁用');

  await typeScore('S-01', 120);
  await page.waitForFunction(() => {
    const el = document.querySelector('#extract-errors');
    return el && (el.textContent.includes('0–100') || el.textContent.includes('0-100'));
  });
  assert(await page.locator('#extract-confirm').isDisabled(), '单项分值超出 0–100 时阻断确认');

  await typeScore('S-01', 20);
  await page.waitForFunction(() => !document.querySelector('#extract-confirm').disabled);
  assert(await page.locator('#extract-confirm').isEnabled(), '分值改回 100 后恢复确认能力');

  await page.locator('#extract-confirm').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#coverage-value');
  assert((await page.evaluate(() => state.view)) === 'outline', '确认抽取后进入大纲确认');
  assert((await textOf('#coverage-value')) === '95.0%', '大纲默认覆盖率按权重计算为 95.0%');
  assert(await page.locator('#outline-start').isDisabled(), '未确认大纲时禁止生成');

  const mappedS07 = page.locator('[data-map-item="S-07"]:checked');
  const mappedS07Count = await mappedS07.count();
  assert(mappedS07Count > 0, '默认大纲存在已映射的 S-07 评分项', 'checked=' + mappedS07Count);
  const s07ChapterId = await mappedS07.first().getAttribute('data-chapter-id');
  const s07 = page.locator('[data-map-item="S-07"][data-chapter-id="' + s07ChapterId + '"]');
  await s07.focus();
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('#coverage-value').textContent.trim() === '85.0%');
  assert((await page.locator('[data-map-item="S-07"]:checked').count()) === 0, '取消全部已映射 S-07 后覆盖率为 85.0%');
  assert((await textOf('#outline-errors')).includes('95'), '覆盖率低于 95% 时给出明确提示');
  assert(await page.locator('#outline-confirm').isDisabled(), '覆盖率低于 95% 时禁止确认大纲');
  assert(await page.locator('#outline-start').isDisabled(), '覆盖率低于 95% 时禁止生成');

  const beforeBypass = await page.evaluate(() => ({ view: state.view, count: state.projects.length }));
  await page.evaluate(() => { startRun(); });
  const afterBypass = await page.evaluate(() => ({ view: state.view, count: state.projects.length }));
  assert(afterBypass.count === beforeBypass.count, '直接调用 startRun 不会创建项目');
  assert(afterBypass.view === beforeBypass.view, 'startRun 自身校验失败后停留在门禁页');
  assert((await textOf('#toast')).includes('95'), 'startRun 校验失败时说明覆盖率原因');

  await s07.focus();
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('#coverage-value').textContent.trim() === '95.0%');
  assert((await page.locator('[data-map-item="S-07"]:checked').count()) === 1, '恢复 S-07 映射后覆盖率为 95.0%');
  assert(await page.locator('#outline-confirm').isEnabled(), '覆盖率恢复 95% 后允许确认大纲');

  const chapterCount = await page.locator('.chapter').count();
  await page.locator('[data-action="add-chapter"]').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction((expected) => document.querySelectorAll('.chapter').length === expected + 1, chapterCount);
  assert((await page.locator('.chapter').last().locator('.chapter-title').inputValue()) === '新章节', '键盘 Enter 可新增章节');
  await page.locator('.chapter').last().locator('[data-action="del-chapter"]').click();
  await page.waitForFunction((expected) => document.querySelectorAll('.chapter').length === expected, chapterCount);
  assert((await page.locator('.chapter').count()) === chapterCount, '删除章节后大纲数量恢复');

  await page.locator('#outline-confirm').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('#outline-start').disabled);
  assert(await page.locator('#outline-start').isEnabled(), '确认大纲后允许生成');

  // 上游修改：回到抽取页修改评分标准，大纲确认必须失效。
  await page.click('[data-action="to-extract"]');
  await page.waitForSelector('#extract-total');
  await page.locator('[data-ex="criteria"][data-id="S-01"]').fill('E2E 修改后的评分标准（上游变更）');
  await page.waitForFunction(() => !document.querySelector('#extract-confirm').disabled);
  await page.locator('#extract-confirm').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#coverage-value');
  assert(await page.locator('#outline-start').isDisabled(), '上游抽取修改后大纲确认失效、生成被阻断');
  assert((await textOf('#outline-banner')).includes('失效'), '大纲页显示确认失效原因');

  const beforeStaleStart = await page.evaluate(() => state.projects.length);
  await page.evaluate(() => { startRun(); });
  assert((await page.evaluate(() => state.projects.length)) === beforeStaleStart, '下游确认失效时 startRun 仍拒绝生成');
  assert((await textOf('#toast')).includes('大纲确认'), '下游失效时 startRun 说明需要重新确认大纲');

  await page.locator('#outline-confirm').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('#outline-start').disabled);

  const projectsBeforeSuccess = await page.evaluate(() => state.projects.length);
  await page.locator('#outline-start').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('.result-hero.success', { timeout: 30000 });
  assert((await textOf('.result-hero.success')).includes('技术方案初稿已生成'), '成功页可达');
  assert((await page.evaluate(() => state.projects.length)) === projectsBeforeSuccess + 1, '成功后新增 1 个项目');
  assert((await page.evaluate(() => project(state.currentId).status)) === 'completed', '项目状态为已完成');
  assert((await textOf('body')).includes('当前为演示模式'), '成功页仍标注演示模式');

  // 模拟失败：设置切到 failure，再走一遍门禁。
  await page.click('[data-action="settings"]');
  await page.click('[data-action="set-mode"][data-mode="failure"]');
  await page.click('[data-action="new"]');
  await page.fill('[data-field="name"]', 'E2E 模拟失败项目');
  await page.click('[data-action="wizard-next"]');
  await page.click('[data-action="sample-file"]');
  await page.waitForSelector('.filecard');
  await page.click('[data-action="wizard-next"]');
  await page.waitForSelector('#req');
  await page.click('[data-action="wizard-next"]');
  await page.waitForSelector('[data-action="to-extract"]');
  assert((await textOf('.mode-select button.active')).includes('模拟失败'), '提交确认页显示已选择模拟失败');
  await page.click('[data-action="to-extract"]');
  await page.waitForSelector('#extract-total');
  await page.locator('#extract-confirm').click();
  await page.waitForSelector('#coverage-value');
  await page.locator('#outline-confirm').click();
  await page.waitForFunction(() => !document.querySelector('#outline-start').disabled);
  await page.locator('#outline-start').click();
  await page.waitForSelector('.result-hero.fail', { timeout: 30000 });
  assert((await textOf('.result-hero.fail')).includes('正在写入飞书文档'), '失败页显示失败阶段');
  assert((await textOf('.fail-code')).includes('E3005'), '失败页显示错误码 E3005');
  assert(await page.locator('[data-action="retry"]').isEnabled(), '失败页提供重试');

  await page.click('[data-action="retry"]');
  await page.waitForSelector('.result-hero.success', { timeout: 30000 });
  assert((await page.evaluate(() => project(state.currentId).status)) === 'completed', '失败后重试可成功');

  // 重试不能绕过：没有确认快照的示例失败项目 p3，重试必须回到抽取确认。
  await page.click('[data-action="projects"]');
  await page.locator('[data-action="retry"][data-id="p3"]').click();
  await page.waitForSelector('#extract-total');
  assert((await page.evaluate(() => state.view)) === 'extract', '缺少确认快照的重试回到抽取确认');
  assert((await textOf('#toast')).includes('不能绕过'), '重试被门禁拦截并说明原因');

  assert(externalRequests.length === 0, '页面没有发起外部网络请求', externalRequests.join(', '));
  assert(pageErrors.length === 0, '页面没有 console error / pageerror', pageErrors.join(' | '));
}

(async () => {
  const started = Date.now();
  let error = null;
  try {
    await main();
  } catch (err) {
    error = err;
    console.error('SMOKE FAILED: ' + (err && err.message ? err.message : String(err)));
    if (!checks.some((c) => c.status === 'FAIL')) {
      checkNo += 1;
      checks.push({ name: '脚本异常终止', status: 'FAIL', detail: String(err && err.message ? err.message : err) });
    }
    if (page) {
      try {
        const shot = path.join(CACHE_ROOT, 'smoke-failure.png');
        await page.screenshot({ path: shot, fullPage: true });
        console.error('失败截图：' + shot);
      } catch (shotErr) {
        console.error('截图失败：' + shotErr.message);
      }
    }
    process.exitCode = 1;
  } finally {
    if (context) {
      try { await context.close(); } catch (e) { /* ignore */ }
    }
    const summary = {
      demo: DEMO,
      cacheRoot: CACHE_ROOT,
      browser: browserName,
      durationMs: Date.now() - started,
      error: error ? String(error.message || error) : null,
      checks
    };
    const summaryPath = path.join(CACHE_ROOT, 'smoke-summary.json');
    try { fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2)); } catch (e) { /* ignore */ }
    console.log('检查项：' + checks.filter((c) => c.status === 'PASS').length + ' passed, ' + checks.filter((c) => c.status === 'FAIL').length + ' failed');
    console.log('结果文件：' + summaryPath);
    if (!error) {
      console.log('SMOKE PASS (' + (Date.now() - started) + ' ms)');
    }
  }
})();
