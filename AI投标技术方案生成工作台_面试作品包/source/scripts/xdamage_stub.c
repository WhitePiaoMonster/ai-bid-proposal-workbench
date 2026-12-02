#include <X11/Xlib.h>
typedef unsigned long Damage;
typedef unsigned long XserverRegion;
Bool XDamageQueryExtension(Display *dpy, int *event_basep, int *error_basep){ if(event_basep)*event_basep=0; if(error_basep)*error_basep=0; return 1; }
int XDamageQueryVersion(Display *dpy, int *major, int *minor){ if(major)*major=1; if(minor)*minor=1; return 1; }
Damage XDamageCreate(Display *dpy, Drawable drawable, int level){ return 1; }
void XDamageDestroy(Display *dpy, Damage damage){}
void XDamageSubtract(Display *dpy, Damage damage, XserverRegion repair, XserverRegion parts){}
void XDamageAdd(Display *dpy, Drawable drawable, XserverRegion region){}
