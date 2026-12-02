// The fight in a small window of its own (R37, the research loop's P-105; Landing 6, December 2026). Where the browser has
// Document Picture-in-Picture (Chrome and its kin on a computer), a button takes the battle scene out of the page into a
// little window that stays on top of everything, so the fight goes on in a corner while the player reads the page's other
// tabs or works in another app (idle RPGs that live on the taskbar: research 024, 042). It is the scene itself, moved, in the
// page's own styles: its listeners and what it remembers come along, and a strike lands there as in the page. A note stands
// where it was, with the way back (#scene-away); closing the window, by whatever way, brings it back too.
//
// The page may be out of sight meanwhile, and a hidden page's timers slow to one a second and then to one a minute. The small
// window is in sight, so its clock moves the game while the page is hidden (`tick`), and its frames draw the fight (`frame`).

const SIZE = { width: 440, height: 300 };   // its first size: the browser remembers what the player makes of it
const KEPT = ['reduced-motion', 'at-rest', 'hold-strike'];   // the page's switches on its body that the fight's styles read

let shown = null;   // the small window while it is open

/** Has this browser one, for this page? Not on a phone, and not for a page inside another's frame (itch.io), where it may not open. */
export const canPopOut = (w = window) => typeof w.documentPictureInPicture?.requestWindow === 'function' && w.top === w;

/** Is the game in sight: its page, or the fight in its small window? */
export const inSight = () => !document.hidden || !!shown;

/** A stylesheet's text with its addresses whole: they are read from the sheet's own place, which a <style> hasn't. */
export const withWholeUrls = (css, base) => css.replace(/url\((["']?)(?!data:|blob:|https?:|\/\/|#)([^"')]+)\1\)/g, (all, q, path) => `url("${new URL(path.trim(), base).href}")`);

/** The small window's body: the page's switches, and its own name. */
export const bodyClasses = list => ['small-window', ...KEPT.filter(c => list.contains(c))].join(' ');

/** The page's stylesheets, as it has them: from the browser's own copy (offline too, and never a newer file than the page's). */
async function dress(win) {
    const doc = win.document;
    doc.title = document.title;
    doc.documentElement.lang = document.documentElement.lang;
    doc.documentElement.style.background = '#0d0a07';   // (dark from its first moment, not white)
    const sheets = await Promise.all([...document.querySelectorAll('link[rel="stylesheet"], style')].map(async node => {
        if (node.localName === 'style') return node.textContent;
        const res = await fetch(node.href, { cache: 'force-cache' });
        if (!res.ok) throw new Error(`${node.href}: ${res.status}`);
        return withWholeUrls(await res.text(), node.href);
    }));
    for (const css of sheets) doc.head.append(Object.assign(doc.createElement('style'), { textContent: css }));
}

/**
 * `root`: the scene's element. `opened(win)` and `closed()`: the scene has moved. `tick()`: the game's clock, every `tickMs`
 * while the page is hidden. `frame()`: draw the fight; `restMs()`: how long the next frame waits (0: not at all).
 */
export function createSmallWindow(root, { opened, closed, tick, tickMs = 100, frame, restMs = () => 0 }) {
    const away = Object.assign(document.createElement('div'), { id: 'scene-away' });
    let opening = null;   // the window on its way: a second press waits for the same one

    /** The page's switches, as they change: the atlas and the text's size on its root, the body's classes. */
    function mirror() {
        if (!shown) return;
        const doc = shown.document;
        doc.documentElement.style.cssText = `${document.documentElement.style.cssText};background:#0d0a07`;
        doc.body.className = bodyClasses(document.body.classList);
    }
    const watch = new MutationObserver(mirror);

    function bringBack(win) {
        if (shown !== win) return;
        shown = null;
        watch.disconnect();
        away.replaceWith(root);
        closed?.();
    }

    function open() {
        if (shown) return Promise.resolve(true);
        if (!canPopOut()) return Promise.resolve(false);
        return (opening ||= bringOut().finally(() => { opening = null; }));
    }

    async function bringOut() {
        let win = null;
        try {
            win = await window.documentPictureInPicture.requestWindow(SIZE);
            await dress(win);
        } catch (err) {   // (the browser said no, or a style couldn't be read: the fight stays in the page)
            console.warn('The small window did not open', err);
            win?.close();
            win = null;
        }
        if (!win || win.closed) return false;   // (closed again before it was ready)
        win.FI = window.FI;   // (a button's own handler, should the scene ever have one)
        root.replaceWith(away);
        shown = win;
        mirror();
        win.document.body.append(root);
        watch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        watch.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
        win.addEventListener('pagehide', () => bringBack(win), { once: true });
        win.setInterval(() => { if (shown === win && document.hidden) tick(); }, tickMs);
        const draw = () => {
            if (shown !== win) return;
            const wait = restMs();
            if (wait > 0) win.setTimeout(() => win.requestAnimationFrame(draw), wait); else win.requestAnimationFrame(draw);
            frame();
        };
        win.requestAnimationFrame(draw);
        opened?.(win);
        return true;
    }

    return {
        open,
        /** The scene back in the page, and the window gone. */
        close() {
            const win = shown;
            if (!win) return;
            bringBack(win);
            win.close();
        },
        get window() { return shown; },
        /** What stands in the scene's place meanwhile (main.js draws it). */
        away
    };
}
