import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

async function check() {
    const [target, selector, ...extra] = process.argv.slice(2);
    if (!target || extra.length) {
        throw new Error('Usage: node check.mjs <HTML file or HTTP(S) URL> [scroll-container selector]');
    }
    const url = /^https?:\/\//i.test(target) ? target : pathToFileURL(resolve(target)).href;
    const { chromium } = await import('playwright-core');
    const browser = await chromium.launch(process.env.CHROME_PATH ?
        { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
    let overflow = false;
    try {
        for (const width of [320, 390, 1024]) {
            const page = await browser.newPage({ viewport: { width, height: 800 } });
            const response = await page.goto(url);
            if (response && !response.ok()) throw new Error('Page returned HTTP ' + response.status());
            if (selector) await page.locator(selector).waitFor({ state: 'visible', timeout: 5000 });
            await page.evaluate(() => document.fonts.ready.then(() => undefined));
            const dimensions = await page.evaluate(() => ({
                viewport: document.documentElement.clientWidth,
                document: document.scrollingElement.scrollWidth
            }));
            let fits = dimensions.document <= dimensions.viewport;
            let detail = '';
            if (selector) {
                const box = await page.locator(selector).evaluate(element => {
                    const visible = element.clientWidth;
                    const content = element.scrollWidth;
                    let scrollable = false;
                    if (content > visible && /^(auto|scroll|overlay)$/.test(getComputedStyle(element).overflowX)) {
                        const start = element.scrollLeft;
                        element.scrollTo({ left: content, behavior: 'instant' });
                        if (element.scrollLeft === start) element.scrollTo({ left: -content, behavior: 'instant' });
                        scrollable = element.scrollLeft !== start;
                        element.scrollTo({ left: start, behavior: 'instant' });
                    }
                    return { visible, content, scrollable };
                });
                fits &&= box.content <= box.visible || box.scrollable;
                detail = ' | container ' + box.visible + 'px, content ' + box.content + 'px' +
                    (box.content > box.visible ? ', scrollable ' + box.scrollable : '');
            }
            console.log((fits ? 'PASS' : 'FAIL') + ' ' + width + 'px | viewport ' + dimensions.viewport +
                'px, document ' + dimensions.document + 'px' + detail);
            overflow ||= !fits;
            await page.close();
        }
    } finally {
        await browser.close();
    }
    return overflow ? 1 : 0;
}

try {
    process.exitCode = await check();
} catch (error) {
    console.error(error.message);
    process.exitCode = 2;
}
