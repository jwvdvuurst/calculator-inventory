// Browser tests for the app in Chromium (the engine of Chrome on Android), with playwright-core pinned.
// Run from tests/: npm test   (requires the locally installed Playwright Chromium build for 1.57.0)
"use strict";

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");

const ROOT = path.resolve(__dirname, "..");
const KEY = "calcinv.collection.v1";
const FILES = {
    "/": ["index.html", "text/html; charset=utf-8"],
    "/index.html": ["index.html", "text/html; charset=utf-8"],
    "/sw.js": ["sw.js", "text/javascript; charset=utf-8"],
    "/manifest.webmanifest": ["manifest.webmanifest", "application/manifest+json"],
    "/icon-192.png": ["icon-192.png", "image/png"],
    "/icon-512.png": ["icon-512.png", "image/png"]
};
const PHONE = { width: 412, height: 915 };
let server, baseUrl, browser, total;
const overrides = new Map(); // served path -> replacement text, for update tests

before(async () => {
    server = http.createServer((req, res) => {
        // Also served under /repo/, like a GitHub Pages project site.
        const url = req.url.split("?")[0];
        const entry = FILES[url.replace(/^\/repo(?=\/)/, "")];
        if (!entry) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { "Content-Type": entry[1], "Cache-Control": "no-cache" });
        res.end(overrides.has(url) ? overrides.get(url) : fs.readFileSync(path.join(ROOT, entry[0])));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/`;
    browser = await chromium.launch();
    total = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "catalogue.json"), "utf8")).calculators.length;
});
after(async () => {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
});

/** Open the app in a fresh context; collects page errors, console errors (including CSP) and foreign requests. */
async function open(options = {}) {
    const context = await browser.newContext({
        viewport: options.viewport || PHONE, isMobile: options.isMobile !== false, hasTouch: true,
        colorScheme: options.colorScheme || "light", acceptDownloads: true,
        serviceWorkers: options.serviceWorkers || "block"
    });
    if (options.init) { await context.addInitScript(options.init.script, options.init.arg); }
    const problems = [];
    context.on("request", (r) => {
        const url = r.url();
        if (url.startsWith("data:") || url.startsWith("blob:")) { return; }
        if (!url.startsWith(baseUrl) || !FILES["/" + url.slice(baseUrl.length).split("?")[0].replace(/^repo\//, "")]) { problems.push("request: " + url); }
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
    page.on("console", (m) => { if (m.type() === "error") { problems.push("console: " + m.text()); } });
    page.on("dialog", (d) => (options.dialog ? options.dialog(d) : d.accept()));
    await page.goto(options.url || baseUrl);
    await page.waitForSelector("#list li");
    return { context, page, problems };
}

const settle = (page) => page.waitForFunction(() => window.CALCINV.state().saving === 0);
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const stats = (page) => page.evaluate(() => ({
    owned: document.getElementById("stat-owned").textContent,
    wish: document.getElementById("stat-wish").textContent,
    total: document.getElementById("stat-total").textContent
}));
const shownIds = (page) => page.$$eval("#list li button.own", (b) => b.map((x) => x.dataset.id));
const button = (page, id, kind) => page.locator(`#list button.${kind}[data-id="${id}"]`);

async function search(page, text) {
    await page.fill("#q", text);
    await page.waitForFunction((t) => window.CALCINV.state().query.text === t, text);
}
async function firstTitle(page) {
    return page.locator("#list li .name").first().textContent();
}
async function idOf(page, title) {
    return page.evaluate((t) => window.CALCINV.state().catalogue.calculators.find((c) => c.title === t).id, title);
}
async function assertClean(problems) {
    assert.deepEqual(problems, [], problems.join("\n"));
}

test("starts empty with the full catalogue, the first page of rows and no foreign requests", async () => {
    const { context, page, problems } = await open();
    assert.equal(await page.title(), "Calculator Collection");
    assert.deepEqual(await stats(page), { owned: "0", wish: "0", total: total.toLocaleString("en-GB") });
    assert.equal(await page.locator("#list li").count(), 100);
    assert.match(await page.locator("#more").textContent(), /Show 100 more/);
    await page.click("#more");
    assert.equal(await page.locator("#list li").count(), 200);
    await assertClean(problems);
    await context.close();
});

test("owned and wish toggles save, switch and clear; wish shows marketplace links", async () => {
    const { context, page, problems } = await open();
    await search(page, "HP 41C");
    assert.equal(await firstTitle(page), "HP 41C");
    const id = await idOf(page, "HP 41C");
    await button(page, id, "own").click();
    await settle(page);
    assert.deepEqual((await stored(page)).items, { [id]: "owned" });
    assert.equal(await button(page, id, "own").getAttribute("aria-pressed"), "true");
    assert.deepEqual(await stats(page), { owned: "1", wish: "0", total: total.toLocaleString("en-GB") });
    assert.match(await page.textContent("#stat-brands"), /HP 1/);

    await button(page, id, "wish").click(); // owned -> wish
    await settle(page);
    assert.deepEqual((await stored(page)).items, { [id]: "wish" });
    const links = await page.$$eval(`#list li:first-child .links a`, (as) => as.map((a) => [a.textContent, a.href, a.target, a.rel]));
    assert.ok(links.some((l) => l[1] === "https://www.marktplaats.nl/q/HP%2041C%20vintage%20rekenmachine/"), JSON.stringify(links));
    assert.ok(links.some((l) => l[1] === "https://www.ebay.com/sch/i.html?_nkw=HP%2041C%20vintage%20calculator"));
    assert.ok(links.some((l) => l[1] === `https://www.calcuseum.com/SCRAPBOOK/BONUS/${id}/1.htm`));
    assert.ok(links.every((l) => l[2] === "_blank" && l[3] === "noopener noreferrer"));

    await button(page, id, "wish").click(); // wish -> none
    await settle(page);
    assert.deepEqual((await stored(page)).items, {});
    assert.equal(await page.locator("#list li:first-child p.links").last().isHidden(), true);
    await assertClean(problems);
    await context.close();
});

test("marketplace search text drops version suffixes and prefixes TI numbers", async () => {
    const { context, page } = await open();
    const texts = await page.evaluate(() => {
        const C = window.CALCINV.Catalogue;
        const all = window.CALCINV.state().catalogue.calculators;
        const find = (t) => all.find((c) => c.title === t);
        return [C.searchText(find("Texas Instruments 30 (version-1)")), C.searchText(find("Curta Type II")),
                C.searchText(find("Sinclair Cambridge (version-3)"))];
    });
    assert.deepEqual(texts, ["TI-30", "Curta Type II", "Sinclair Cambridge"]);
    // "vintage" only when the year is known and more than 20 years ago; the site's own word for calculator.
    const urls = await page.evaluate(() => {
        const C = window.CALCINV.Catalogue;
        const hp = window.CALCINV.state().catalogue.calculators.find((c) => c.title === "HP 41C"); // 1979
        const noYear = Object.assign({}, hp, { year: null });
        return [C.marketLinks(hp, 1999), C.marketLinks(hp, 2000), C.marketLinks(noYear, 2026)].map((l) => l.map((x) => x.url));
    });
    assert.deepEqual(urls, [
        ["https://www.marktplaats.nl/q/HP%2041C%20rekenmachine/", "https://www.ebay.com/sch/i.html?_nkw=HP%2041C%20calculator"],
        ["https://www.marktplaats.nl/q/HP%2041C%20vintage%20rekenmachine/", "https://www.ebay.com/sch/i.html?_nkw=HP%2041C%20vintage%20calculator"],
        ["https://www.marktplaats.nl/q/HP%2041C%20rekenmachine/", "https://www.ebay.com/sch/i.html?_nkw=HP%2041C%20calculator"]
    ]);
    const slashes = await page.evaluate(() => window.CALCINV.state().catalogue.calculators
        .filter((c) => c.model.includes("/")).map((c) => window.CALCINV.Catalogue.searchText(c)));
    assert.ok(slashes.length >= 3 && slashes.every((t) => !t.includes("/")), JSON.stringify(slashes));
    await context.close();
});

test("Triumph-Adler is one brand, found by its Adler and Triumph badges; multi-source models are searchable", async () => {
    const { context, page, problems } = await open();
    for (const text of ["adler 108t", "triumph 108 t", "triumph-adler 108T"]) {
        await search(page, text);
        const ids = await shownIds(page);
        assert.ok(ids.length >= 2, text);
        assert.ok(await page.evaluate((list) => list.every((i) => window.CALCINV.state().catalogue.byId.get(i).brand === "triumphadler"), ids.slice(0, 2)), text);
    }
    assert.ok((await page.$$eval("#brand option", (os) => os.map((o) => o.textContent))).some((x) => x.startsWith("Triumph-Adler")));
    await search(page, "fx-cg50");
    assert.equal(await firstTitle(page), "Casio fx-CG50");
    await search(page, "hp 49g");
    assert.deepEqual((await shownIds(page)).slice(0, 2).sort(), ["314634", "m-hp-49g"]);
    await assertClean(problems);
    await context.close();
});

test("suggest for the catalogue: a GitHub form link with only brand, model, year and type of the ticked calculators", async () => {
    const { context, page, problems } = await open();
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseUrl });
    assert.match(await page.textContent("#suggest-status"), /not added any calculators/);
    assert.equal(await page.isHidden("#suggest-actions"), true);
    await page.click("#add-custom");
    await page.fill("#d-note", "secret note");
    await page.fill("#d-price", "12.50");
    await addCustom(page, { brand: "Commodore", model: "SR4148", year: "1976", type: "Pocket" }, "owned");
    await settle(page);
    await page.click("#add-custom");
    await addCustom(page, { brand: "Casio", model: "fx-1|2" }, "wish");
    await settle(page);
    assert.deepEqual(await page.$$eval("#suggest-list label", (ls) => ls.map((l) => l.textContent)),
        ["Casio fx-1|2", "Commodore SR4148 (1976) · Pocket"]);
    const href = async () => page.getAttribute("#suggest-open a", "href");
    let url = new URL(await href());
    assert.equal(url.origin + url.pathname, "https://github.com/jwvdvuurst/calculator-inventory/issues/new");
    assert.equal(url.searchParams.get("template"), "calculator-suggestion.yml");
    assert.equal(url.searchParams.get("title"), "Catalogue suggestion: 2 calculators");
    assert.equal(url.searchParams.get("calculators"), "Casio | fx-1/2 |  | \nCommodore | SR4148 | 1976 | Pocket");
    assert.ok(!/secret|12\.5|owned|wish/i.test(decodeURIComponent(url.search)), url.search); // no personal details, no marks
    assert.equal(await page.getAttribute("#suggest-open a", "target"), "_blank");
    // Copy first, then the GitHub button; a counter of the ticked calculators.
    assert.deepEqual(await page.$$eval("#suggest-actions > *", (es) => es.map((e) => e.id)), ["suggest-copy", "suggest-open"]);
    assert.equal(await page.textContent("#suggest-count"), "2 of 2 selected for suggesting");
    // Untick one: the link has only the other.
    await page.uncheck("#suggest-list input >> nth=0");
    assert.equal(await page.textContent("#suggest-count"), "1 of 2 selected for suggesting");
    url = new URL(await href());
    assert.equal(url.searchParams.get("title"), "Catalogue suggestion: Commodore SR4148");
    assert.equal(url.searchParams.get("calculators"), "Commodore | SR4148 | 1976 | Pocket");
    // Opening the form also copies the list (GitHub's app may open an empty form). The test keeps the page here.
    await page.evaluate(() => navigator.clipboard.writeText(""));
    await page.$eval("#suggest-open a", (a) => a.addEventListener("click", (e) => e.preventDefault()));
    await page.click("#suggest-open a");
    await page.waitForFunction(() => /also copied/.test(document.querySelector("#suggest-status").textContent));
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "Commodore | SR4148 | 1976 | Pocket");
    await page.click("#suggest-copy");
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "Commodore | SR4148 | 1976 | Pocket");
    assert.match(await page.textContent("#suggest-status"), /1 calculator copied/);
    // The tick stays when other things change; none ticked: no link, no copy.
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    assert.equal(await page.isChecked("#suggest-list input >> nth=0"), false);
    await page.uncheck("#suggest-list input >> nth=1");
    assert.equal(await page.locator("#suggest-open a").count(), 0);
    assert.match(await page.textContent("#suggest-status"), /Tick at least one/);
    assert.equal(await page.isDisabled("#suggest-copy"), true);
    assert.equal(await page.textContent("#suggest-count"), "0 of 2 selected for suggesting");
    // Too long for one address: no link, a message instead.
    const lengths = await page.evaluate(() => {
        const S = window.CALCINV.Suggest;
        const many = Array.from({ length: 200 }, (_, i) => ({ brandName: "Brand", model: "Model number " + i, year: 1980, form: "Pocket", title: "x" }));
        return { many: S.url(many), few: S.url(many.slice(0, 3)).length, max: S.MAX_CALCS,
            twenty: S.url(many.slice(0, 20)) !== null, twentyOne: S.url(many.slice(0, 21)) };
    });
    assert.equal(lengths.many, null);
    assert.ok(lengths.few < 6000);
    // At most 20 per suggestion, the limit of the suggestion check (config/catalogue-contribution.json).
    assert.equal(lengths.max, 20);
    assert.equal(lengths.twenty, true);
    assert.equal(lengths.twentyOne, null);
    await assertClean(problems);
    await context.close();
});

test("persists after reload and in a new page", async () => {
    const { context, page } = await open();
    await search(page, "curta");
    const ids = await shownIds(page);
    assert.deepEqual(ids.sort(), ["m-curta-1", "m-curta-2"]);
    await button(page, "m-curta-1", "own").click();
    await button(page, "m-curta-2", "wish").click();
    await settle(page);
    await page.reload();
    await page.waitForSelector("#list li");
    assert.deepEqual(await stats(page), { owned: "1", wish: "1", total: total.toLocaleString("en-GB") });
    const second = await context.newPage();
    await second.goto(baseUrl);
    await second.waitForSelector("#list li");
    await second.check('input[name="status"][value="wish"]', { force: true });
    assert.deepEqual(await shownIds(second), ["m-curta-2"]);
    await context.close();
});

test("search matches punctuation-free, multi-word, brand aliases and AKA names, quickly", async () => {
    const { context, page, problems } = await open();
    await search(page, "fx-82");
    assert.equal(await firstTitle(page), "Casio FX82");
    await search(page, "hp 41-c"); // "41-c" appears nowhere in the data: only the punctuation-free match finds it
    assert.equal(await firstTitle(page), "HP 41C");
    await search(page, "HP 41"); // prefix ranking: the 41 series before other brands' models containing "41"
    assert.match(await firstTitle(page), /^HP 41/);
    await search(page, "hewlett 12c");
    assert.equal(await firstTitle(page), "HP 12C");
    await search(page, "oxford 100");
    assert.equal(await firstTitle(page), "Sinclair 100");
    for (const text of ["ti 30", "TI-30", "texas instruments 30"]) {
        await search(page, text);
        assert.match(await firstTitle(page), /^Texas Instruments 30 \(version-1\)$/, text);
    }
    await search(page, "college"); // without the accent
    assert.ok((await page.$$eval("#list li .name", (n) => n.map((x) => x.textContent))).some((x) => x === "Casio FX92 Coll\u00e9ge")); // calcuseum spells it with é
    await search(page, "zzzz-no-such-calculator");
    assert.equal(await page.locator("#list li").count(), 0);
    assert.equal(await page.isVisible("#empty"), true);
    const ms = await page.evaluate(() => {
        const s = window.CALCINV.state();
        const t0 = performance.now();
        for (let i = 0; i < 10; i += 1) { window.CALCINV.Query.run(s.catalogue.calculators, s.collection.items, { text: "sharp el 5", sort: "brand" }); }
        return (performance.now() - t0) / 10;
    });
    assert.ok(ms < 60, `search took ${ms} ms`);
    await assertClean(problems);
    await context.close();
});

test("filters by brand, type and decade; sorts by year with unknown years last", async () => {
    const { context, page } = await open();
    await page.selectOption("#brand", "sinclair");
    await page.waitForFunction(() => document.getElementById("result-count").textContent === "47 calculators");
    await page.selectOption("#decade", "1970");
    await page.selectOption("#sort", "year-asc");
    const years = await page.evaluate(() => window.CALCINV.state().catalogue && Array.from(document.querySelectorAll("#list li button.own"))
        .map((b) => window.CALCINV.state().catalogue.byId.get(b.dataset.id).year));
    assert.ok(years.length > 30 && years.every((y) => y >= 1970 && y < 1980), JSON.stringify(years));
    assert.deepEqual(years, [...years].sort((a, b) => a - b));
    await page.selectOption("#decade", "");
    await page.selectOption("#brand", "");
    await page.selectOption("#form", "Credit Card");
    await page.selectOption("#sort", "year-desc");
    const rows = await page.evaluate(() => window.CALCINV.Query.run(window.CALCINV.state().catalogue.calculators,
        window.CALCINV.state().collection.items, { form: "Credit Card", sort: "year-desc" }).map((c) => c.year));
    const known = rows.filter((y) => y !== null);
    assert.deepEqual(known, [...known].sort((a, b) => b - a));
    assert.ok(rows.indexOf(null) === -1 || rows.slice(rows.indexOf(null)).every((y) => y === null), "unknown years last");
    await context.close();
});

test("copy wishlist copies titles; empty wishlist says so", async () => {
    const { context, page, problems } = await open();
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseUrl });
    await page.click("#copy-wishlist");
    assert.match(await page.textContent('[data-banner="copy"]'), /empty/);
    await search(page, "curta");
    await button(page, "m-curta-2", "wish").click();
    await settle(page);
    await page.click("#copy-wishlist");
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "Curta Type II (1954)");
    await assertClean(problems);
    await context.close();
});

async function exportFile(page) {
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-download")]);
    return JSON.parse(fs.readFileSync(await download.path(), "utf8"));
}

async function importText(page, text, name = "backup.json") {
    await page.setInputFiles("#import-file", { name, mimeType: "application/json", buffer: Buffer.from(text) });
}

const sizeLimits = (page) => page.evaluate(() => {
    const v = window.CALCINV.Validation;
    return { state: v.MAX_STATE_CHARS, chars: v.MAX_IMPORT_CHARS, bytes: v.MAX_IMPORT_BYTES };
});

/**
 * Store (in the page) a collection of `target` characters or just under (at most 25 fewer): details with
 * every text field at its maximum length, made of `ch`, then wishlist marks to fill up. With extra,
 * m-curta-1 is owned and has a 500-character note. Returns the stored size.
 */
function buildLarge({ target, ch, key, extra }) {
    const C = window.CALCINV.Collection;
    const d = { items: new Map(), custom: new Map(), corrections: new Map(), details: new Map() };
    if (extra) { d.items.set("m-curta-1", "owned"); d.details.set("m-curta-1", { t: "a".repeat(500) }); }
    const full = { c: ch.repeat(40), s: ch.repeat(40), f: ch.repeat(60), t: ch.repeat(1000) };
    const id = (prefix, i) => prefix + String(i).padStart(5, "0");
    const fill = (map, prefix, value) => {
        map.set(id(prefix, 0), value); const one = C.size(d);
        map.set(id(prefix, 1), value); const per = C.size(d) - one;
        map.delete(id(prefix, 0)); map.delete(id(prefix, 1));
        if (one > target) { return; }
        const n = Math.floor((target - one) / per) + 1;
        for (let i = 0; i < n; i += 1) { map.set(id(prefix, i), value); }
    };
    fill(d.details, "m-big-", full);
    fill(d.items, "m-pad-", "wish");
    localStorage.setItem(key, JSON.stringify(C.serialise(Object.assign({ updatedAt: "2026-12-28T00:00:00.000Z" }, d))));
    return C.size(d);
}

/** The stored collection without updatedAt, for comparisons. */
const storedBody = (text) => { const data = JSON.parse(text); delete data.updatedAt; return data; };

test("export, then import with merge (owned wins) and replace", async () => {
    const { context, page, problems } = await open();
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    const backup = await exportFile(page);
    assert.equal(backup.app, "calculator-inventory");
    assert.equal(backup.schemaVersion, 4);
    assert.deepEqual(backup.items, { "m-curta-1": "owned" });
    assert.deepEqual(backup.custom, {});
    assert.deepEqual(backup.corrections, {});
    assert.deepEqual(backup.details, {});

    // Current: curta-1 owned. Import: curta-1 wish, curta-2 wish.
    await importText(page, JSON.stringify({ app: "calculator-inventory", schemaVersion: 1, items: { "m-curta-1": "wish", "m-curta-2": "wish" } }));
    await page.waitForSelector("#import-review:not([hidden])");
    await page.click("#import-merge");
    await settle(page);
    assert.deepEqual((await stored(page)).items, { "m-curta-1": "owned", "m-curta-2": "wish" });

    await importText(page, JSON.stringify(backup));
    await page.waitForSelector("#import-review:not([hidden])");
    assert.match(await page.textContent("#import-summary"), /1 current mark\(s\) are removed/);
    await page.click("#import-replace");
    await settle(page);
    assert.deepEqual((await stored(page)).items, { "m-curta-1": "owned" });
    await assertClean(problems);
    await context.close();
});

test("replace and clear ask for confirmation and do nothing when declined", async () => {
    let answer = false;
    const { context, page } = await open({ dialog: (d) => (answer ? d.accept() : d.dismiss()) });
    await search(page, "curta");
    answer = true;
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    answer = false;
    await page.click("#reset");
    await importText(page, JSON.stringify({ app: "calculator-inventory", schemaVersion: 1, items: {} }));
    await page.waitForSelector("#import-review:not([hidden])");
    await page.click("#import-replace");
    await page.waitForTimeout(100);
    assert.deepEqual((await stored(page)).items, { "m-curta-1": "owned" });
    answer = true;
    await page.click("#reset");
    await settle(page);
    assert.deepEqual((await stored(page)).items, {});
    await context.close();
});

test("invalid imports are rejected and change nothing", async () => {
    const { context, page, problems } = await open();
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    const before = JSON.stringify(await stored(page));
    const limits = await sizeLimits(page);
    let deep = "1"; for (let i = 0; i < 5000; i += 1) { deep = "[" + deep + "]"; }
    const cases = [
        ["{not json", /not valid JSON/],
        [JSON.stringify({ app: "calculator-inventory", schemaVersion: 99, items: {} }), /newer version/],
        [JSON.stringify({ app: "calculator-inventory", items: {} }), /schema version/],
        [JSON.stringify({ app: "calculator-inventory", schemaVersion: 1, items: { "m-curta-1": true } }), /Invalid identifiers/],
        [JSON.stringify({ app: "calculator-inventory", schemaVersion: 1, items: { "<img src=x onerror=alert(1)>": "owned" } }), /Invalid identifiers/],
        ['{"app":"calculator-inventory","schemaVersion":1,"items":{"__proto__":"owned"}}', /Invalid identifiers/],
        [JSON.stringify({ app: "calculator-inventory", schemaVersion: 1, items: { "m-x\u202e": "owned" } }), /Invalid identifiers or values: m-x(?!\u202e)/],
        [JSON.stringify({ app: "dmc25-inventory", schemaVersion: 1, owned: {} }), /not a backup of this app/],
        [JSON.stringify({ app: "calculator-inventory", schemaVersion: 1, items: { "m-curta-1": "owned", " m-curta-1 ": "wish" } }), /Invalid identifiers/],
        [JSON.stringify({ app: "calculator-inventory", schemaVersion: 1, items: { x: deep } }), /./],
        ["x".repeat(limits.chars + 10), /too large/],          // over the limit in characters
        ["\u20ac".repeat(limits.bytes / 3 + 10), /too large/]  // over the limit in bytes
    ];
    for (const [text, pattern] of cases) {
        await importText(page, text);
        await page.waitForSelector('[data-banner="import"]');
        assert.match(await page.textContent('[data-banner="import"]'), pattern);
        assert.match(await page.textContent('[data-banner="import"]'), /has not changed/);
        assert.equal(JSON.stringify(await stored(page)), before);
        await page.evaluate(() => document.querySelector('[data-banner="import"]').remove());
    }
    assert.equal(await page.isHidden("#import-review"), true);
    // A valid file after a failed one: the old error disappears.
    await importText(page, "{not json");
    await page.waitForSelector('[data-banner="import"]');
    await importText(page, JSON.stringify({ app: "calculator-inventory", schemaVersion: 1, items: {} }));
    await page.waitForSelector("#import-review:not([hidden])");
    assert.equal(await page.locator('[data-banner="import"]').count(), 0);
    await assertClean(problems);
    await context.close();
});

test("damaged storage at start: copied aside, saving off until the user starts empty; the copy can be downloaded", async () => {
    const init = { script: (k) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(k, "{broken"); } }, arg: KEY };
    const { context, page } = await open({ init });
    assert.match(await page.textContent('[data-banner="stored"]'), /damaged.*Saving is off/);
    const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes(".damaged.")));
    assert.equal(keys.length, 1);
    assert.equal(await page.isVisible("#recovery"), true);
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), KEY), "{broken", "not overwritten before the user decides");
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#recovery-download")]);
    assert.equal(fs.readFileSync(await download.path(), "utf8"), "{broken");
    await page.click('[data-banner="stored"] button:has-text("Start with an empty collection")');
    await settle(page);
    await button(page, "m-curta-2", "wish").click();
    await settle(page);
    assert.deepEqual((await stored(page)).items, { "m-curta-1": "owned", "m-curta-2": "wish" });
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes(".damaged.")).length), 1);
    await context.close();
});

test("merging cannot grow the collection past the limit; large stored data is never treated as damaged", async () => {
    const { context, page } = await open();
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    const file = (prefix) => JSON.stringify({ app: "calculator-inventory", schemaVersion: 1,
        items: Object.fromEntries(Array.from({ length: 15000 }, (_, i) => [`m-${prefix}-${i}`, "wish"])) });
    await importText(page, file("a"));
    await page.waitForSelector("#import-review:not([hidden])");
    await page.click("#import-merge");
    await settle(page);
    assert.equal(Object.keys((await stored(page)).items).length, 15001);
    await importText(page, file("b"));
    await page.waitForSelector("#import-review:not([hidden])");
    await page.click("#import-merge");
    await page.waitForSelector('[data-banner="import"]');
    assert.match(await page.textContent('[data-banner="import"]'), /more than 20,000 entries. Nothing was changed/);
    assert.equal(Object.keys((await stored(page)).items).length, 15001);
    // Stored data above the file limit (for example from an older version) still loads.
    await page.evaluate((k) => {
        const items = Object.fromEntries(Array.from({ length: 30000 }, (_, i) => [`m-c-${i}`, "wish"]));
        items["m-curta-1"] = "owned";
        localStorage.setItem(k, JSON.stringify({ schemaVersion: 1, items }));
    }, KEY);
    await page.reload();
    await page.waitForSelector("#list li");
    assert.equal(await page.locator('[data-banner="stored"]').count(), 0);
    assert.equal((await stats(page)).owned, "1");
    await context.close();
});

test("one bad stored entry is skipped, the rest kept, the original copied aside", async () => {
    const init = { script: (k) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1");
        localStorage.setItem(k, JSON.stringify({ schemaVersion: 1, items: { "m-curta-1": "owned", "bad id": "owned", "m-curta-2": "maybe" } })); } }, arg: KEY };
    const { context, page } = await open({ init });
    assert.match(await page.textContent('[data-banner="stored"]'), /2 invalid entries/);
    assert.deepEqual(await stats(page), { owned: "1", wish: "0", total: total.toLocaleString("en-GB") });
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes(".damaged.")).length), 1);
    await context.close();
});

test("data from a newer schema is never overwritten; it can be set aside", async () => {
    const newer = JSON.stringify({ schemaVersion: 5, items: { "m-curta-1": "owned" }, custom: {}, extra: true });
    const init = { script: (a) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(a[0], a[1]); } }, arg: [KEY, newer] };
    const { context, page } = await open({ init });
    assert.match(await page.textContent('[data-banner="stored"]'), /newer version/);
    await search(page, "curta");
    await button(page, "m-curta-2", "wish").click();
    await settle(page);
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), KEY), newer);
    assert.match(await page.textContent("#storage-status"), /Saving is off/);
    await page.click('[data-banner="stored"] button:has-text("Set this data aside")');
    await settle(page);
    assert.deepEqual((await stored(page)).items, { "m-curta-2": "wish" });
    const copies = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes(".damaged.")).map((k) => localStorage.getItem(k)));
    assert.deepEqual(copies, [newer]);
    await context.close();
});

test("schema migration from the hypothetical version 0 (array of owned ids)", async () => {
    const init = { script: (k) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(k, JSON.stringify(["m-curta-1", "99999"])); } }, arg: KEY };
    const { context, page } = await open({ init });
    assert.deepEqual(await stats(page), { owned: "1", wish: "0", total: total.toLocaleString("en-GB") });
    assert.match(await page.textContent("#stat-unknown"), /1 stored entry is not in this catalogue/);
    await search(page, "curta");
    await button(page, "m-curta-2", "own").click();
    await settle(page);
    assert.deepEqual((await stored(page)).items, { "99999": "owned", "m-curta-1": "owned", "m-curta-2": "owned" });
    await context.close();
});

test("unavailable storage shows a permanent warning and the app still works in memory", async () => {
    const init = { script: () => { Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } }); } };
    const { context, page } = await open({ init });
    assert.match(await page.textContent('[data-banner="save"]'), /not possible/);
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    assert.equal((await stats(page)).owned, "1");
    await context.close();
});

test("two tabs: a change in one appears in the other and unsaved changes are kept", async () => {
    const { context, page } = await open();
    const other = await context.newPage();
    await other.goto(baseUrl);
    await other.waitForSelector("#list li");
    await search(page, "curta");
    await search(other, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    await other.waitForFunction(() => document.getElementById("stat-owned").textContent === "1");
    assert.equal(await button(other, "m-curta-1", "own").getAttribute("aria-pressed"), "true");
    await button(other, "m-curta-2", "wish").click();
    await settle(other);
    await page.waitForFunction(() => document.getElementById("stat-wish").textContent === "1");
    assert.deepEqual((await stored(page)).items, { "m-curta-1": "owned", "m-curta-2": "wish" });
    await context.close();
});

test("rapid taps in two tabs are all kept (saves are serialised with Web Locks)", async () => {
    const { context, page } = await open();
    const other = await context.newPage();
    await other.goto(baseUrl);
    await other.waitForSelector("#list li");
    const ids = await page.evaluate(() => window.CALCINV.state().catalogue.calculators.slice(0, 20).map((c) => c.id));
    await Promise.all([
        page.evaluate((list) => { list.slice(0, 10).forEach((id) => document.querySelector(`button.own[data-id="${id}"]`).click()); }, ids),
        other.evaluate((list) => { list.slice(10).forEach((id) => document.querySelector(`button.wish[data-id="${id}"]`).click()); }, ids)
    ]);
    await settle(page);
    await settle(other);
    const items = (await stored(page)).items;
    assert.equal(Object.keys(items).length, 20, JSON.stringify(items));
    await context.close();
});

test("service worker installs, and the app starts offline after a reload", async () => {
    const { context, page, problems } = await open({ serviceWorkers: "allow" });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 10000 }).catch(() => page.reload());
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    const keys = await page.evaluate(() => caches.keys());
    assert.equal(keys.length, 1);
    assert.equal(keys[0], "calcinv-" + baseUrl + "-" + fs.readFileSync(path.join(ROOT, "sw.js"), "utf8").match(/const VERSION = "([^"]*)"/)[1]);
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector("#list li");
    assert.equal(await page.title(), "Calculator Collection");
    await context.setOffline(false);
    assert.deepEqual(problems.filter((p) => !p.includes("ERR_INTERNET_DISCONNECTED")), []);
    assert.equal(await page.locator('[data-banner="update"]').count(), 0, "no update notice on first install");
    await context.close();
});

test("without Web Locks, simultaneous taps in two tabs are still all kept", async () => {
    const init = { script: () => { Object.defineProperty(Navigator.prototype, "locks", { get() { return undefined; } }); } };
    const { context, page } = await open({ init });
    const other = await context.newPage();
    await other.goto(baseUrl);
    await other.waitForSelector("#list li");
    assert.equal(await page.evaluate(() => navigator.locks), undefined);
    const ids = await page.evaluate(() => window.CALCINV.state().catalogue.calculators.slice(0, 40).map((c) => c.id));
    await Promise.all([
        page.evaluate((list) => { list.slice(0, 20).forEach((id) => document.querySelector(`button.own[data-id="${id}"]`).click()); }, ids),
        other.evaluate((list) => { list.slice(20).forEach((id) => document.querySelector(`button.wish[data-id="${id}"]`).click()); }, ids)
    ]);
    await page.waitForFunction((k) => Object.keys(JSON.parse(localStorage.getItem(k)).items).length === 40, KEY, { timeout: 10000 });
    await context.close();
});

test("if something else clears the cache, the next online visit refills it and offline start works again", async () => {
    const { context, page } = await open({ serviceWorkers: "allow" });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 10000 }).catch(() => page.reload());
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await page.evaluate(async () => { for (const key of await caches.keys()) { await caches.delete(key); } });
    await page.reload(); // online: served from the network, cache refilled in the background
    await page.waitForSelector("#list li");
    await page.waitForFunction(async () => { const k = await caches.keys(); return k.length === 1 && (await (await caches.open(k[0])).keys()).length === 5; });
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector("#list li");
    await context.setOffline(false);
    await context.close();
});

test("under a subpath: offline start, then an update is announced and served after reload", async () => {
    const repo = baseUrl + "repo/";
    const { context, page, problems } = await open({ serviceWorkers: "allow", url: repo });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 10000 }).catch(() => page.reload());
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    assert.equal(await page.evaluate(() => navigator.serviceWorker.controller.scriptURL), repo + "sw.js");
    const oldKeys = await page.evaluate(() => caches.keys());

    const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8").replace(/const VERSION = "[^"]*";/, 'const VERSION = "test-update-v2";');
    const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8").replace("<title>Calculator Collection</title>", "<title>Calculator Collection v2</title>");
    try {
        // A half-finished deploy (CDN still serving the old index.html with the new sw.js) must not be installed.
        overrides.set("/repo/sw.js", sw);
        await page.reload();
        await page.waitForSelector("#list li");
        await page.waitForTimeout(1500);
        assert.equal(await page.locator('[data-banner="update"]').count(), 0);
        assert.deepEqual(await page.evaluate(() => caches.keys()), oldKeys);

        // The complete deploy: a changed title (outside the hashed script and style) and the matching version stamp.
        const stamped = html.replace(/<meta name="app-version" content="[^"]*">/, '<meta name="app-version" content="test-update-v2">');
        overrides.set("/repo/", stamped); overrides.set("/repo/index.html", stamped);
        await page.reload(); // served from the old cache; the browser finds the new sw.js
        await page.waitForSelector("#list li");
        assert.equal(await page.title(), "Calculator Collection");
        await page.waitForSelector('[data-banner="update"]', { timeout: 15000 });
        assert.match(await page.textContent('[data-banner="update"]'), /Reload every open copy of the app/);
        await Promise.all([page.waitForNavigation(), page.click('[data-banner="update"] button')]);
        await page.waitForSelector("#list li");
        assert.equal(await page.title(), "Calculator Collection v2");
        const keys = await page.evaluate(() => caches.keys());
        assert.deepEqual(keys, ["calcinv-" + repo + "-test-update-v2"]);
        assert.notDeepEqual(keys, oldKeys);
    } finally {
        overrides.clear();
    }
    assert.deepEqual(problems, []);
    await context.close();
});

// ---------------------------------------------------------------------------
// Calculators added by the user (schema version 2)
// ---------------------------------------------------------------------------

async function addCustom(page, fields, status) {
    await page.waitForSelector("#custom-dialog[open]");
    if (fields.brand !== undefined) { await page.fill("#custom-brand", fields.brand); }
    if (fields.model !== undefined) { await page.fill("#custom-model", fields.model); }
    if (fields.year !== undefined) { await page.fill("#custom-year", fields.year); }
    if (fields.type !== undefined) { await page.fill("#custom-type", fields.type); }
    if (status !== undefined) { await page.check(`input[name="custom-status"][value="${status}"]`, { force: true }); }
    await page.click("#custom-save");
}
const customIds = async (page) => Object.keys((await stored(page)).custom);

test("add a missing calculator: saved, listed, searchable, filterable, marked and counted", async () => {
    const { context, page, problems } = await open();
    await page.click("#add-custom");
    await addCustom(page, { brand: "Commodore", model: "SR4148", year: "1976", type: "Pocket" }, "owned");
    await settle(page);
    const data = await stored(page);
    assert.equal(data.schemaVersion, 4);
    const [id] = Object.keys(data.custom);
    assert.match(id, /^u-[a-z0-9]{6,24}$/);
    assert.deepEqual(data.custom[id], { b: "Commodore", m: "SR4148", y: 1976, f: "Pocket" });
    assert.deepEqual(data.items, { [id]: "owned" });
    assert.equal(await page.isHidden("#custom-dialog"), true);
    // Shown in the list, with the filters cleared and a search for it.
    assert.equal(await page.inputValue("#q"), "Commodore SR4148");
    assert.equal(await firstTitle(page), "Commodore SR4148");
    assert.match(await page.locator("#list li .meta").first().textContent(), /1976 · Pocket · added by you/);
    assert.equal(await button(page, id, "own").getAttribute("aria-pressed"), "true");
    assert.deepEqual(await stats(page), { owned: "1", wish: "0", total: (total + 1).toLocaleString("en-GB") });
    assert.match(await page.textContent("#stat-brands"), /Commodore 1/);
    assert.match(await page.textContent("#stat-added"), /1 calculator you added/);
    // A known brand: it joins that brand's models in the filter; punctuation-free search finds it.
    assert.equal(await page.evaluate((i) => window.CALCINV.state().catalogue.byId.get(i).brand, id), "commodore");
    await search(page, "");
    await page.selectOption("#brand", "commodore");
    await page.check('input[name="status"][value="owned"]', { force: true });
    assert.deepEqual(await shownIds(page), [id]);
    await page.check('input[name="status"][value="all"]', { force: true });
    await page.selectOption("#brand", "");
    await search(page, "sr-4148");
    assert.equal(await firstTitle(page), "Commodore SR4148");
    // Wish: marketplace links use the brand name; there is no calcuseum link, but a web search for the year.
    await button(page, id, "wish").click();
    await settle(page);
    const links = await page.$$eval("#list li:first-child .links a", (as) => as.map((a) => a.href));
    assert.deepEqual(links, ["https://www.google.com/search?q=Commodore%20SR4148%20calculator%20year%20introduced",
        "https://www.marktplaats.nl/q/Commodore%20SR4148%20vintage%20rekenmachine/",
        "https://www.ebay.com/sch/i.html?_nkw=Commodore%20SR4148%20vintage%20calculator"]);
    // Kept after a reload.
    await page.reload();
    await page.waitForSelector("#list li");
    assert.deepEqual(await stats(page), { owned: "0", wish: "1", total: (total + 1).toLocaleString("en-GB") });
    await assertClean(problems);
    await context.close();
});

test("an empty search offers to add the calculator, prefilled from the search; a known brand joins its models", async () => {
    const { context, page, problems } = await open();
    await search(page, "casio fx-9750GIII");
    await page.waitForSelector("#empty:not([hidden])");
    await page.click("#add-from-search");
    await page.waitForSelector("#custom-dialog[open]");
    assert.equal(await page.inputValue("#custom-brand"), "Casio");
    assert.equal(await page.inputValue("#custom-model"), "fx-9750GIII");
    assert.equal(await page.evaluate(() => document.activeElement.id), "custom-model");
    await addCustom(page, {}, "wish");
    await settle(page);
    const data = await stored(page);
    const [id] = Object.keys(data.custom);
    assert.deepEqual(data.custom[id], { b: "Casio", m: "fx-9750GIII" });
    assert.deepEqual(data.items, { [id]: "wish" });
    assert.equal(await page.evaluate((i) => window.CALCINV.state().catalogue.byId.get(i).brand, id), "casio");
    await search(page, "");
    await page.selectOption("#brand", "casio");
    await page.check('input[name="status"][value="wish"]', { force: true });
    assert.deepEqual(await shownIds(page), [id]);
    // An unknown brand: the whole search becomes the model.
    await search(page, "Brunsviga 13RK");
    await page.click("#add-from-search");
    assert.equal(await page.inputValue("#custom-brand"), "");
    assert.equal(await page.inputValue("#custom-model"), "Brunsviga 13RK");
    await page.click("#custom-cancel");
    assert.equal(await page.isHidden("#custom-dialog"), true);
    assert.equal((await customIds(page)).length, 1);
    await assertClean(problems);
    await context.close();
});

test("the form checks its fields and warns about a model that is already listed", async () => {
    let answer = false;
    const asked = [];
    const { context, page } = await open({ dialog: (d) => { asked.push(d.message()); return answer ? d.accept() : d.dismiss(); } });
    await page.click("#add-custom");
    await addCustom(page, { brand: "", model: "X1" });
    assert.match(await page.textContent("#custom-error"), /brand/);
    await addCustom(page, { brand: "Acme", model: "   " });
    assert.match(await page.textContent("#custom-error"), /model/);
    for (const year of ["78", "19x8", "1500", "2200"]) {
        await addCustom(page, { brand: "Acme", model: "X1", year });
        assert.match(await page.textContent("#custom-error"), /four digits/, year);
    }
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), KEY), null);
    // Control and bidi characters are removed and whitespace collapsed.
    await addCustom(page, { brand: "  Ac\u202eme  ", model: "X\u200b 1\t2", year: "" }, "");
    await settle(page);
    const data = await stored(page);
    assert.deepEqual(Object.values(data.custom), [{ b: "Acme", m: "X 1 2" }]);
    assert.deepEqual(data.items, {});
    // Already in the catalogue: asks, and saves nothing when declined.
    await page.click("#add-custom");
    await addCustom(page, { brand: "hewlett packard", model: "41-C" });
    assert.match(asked.at(-1), /HP 41C is already in the catalogue/);
    assert.equal(await page.isVisible("#custom-dialog"), true);
    assert.equal((await customIds(page)).length, 1);
    answer = true;
    await page.click("#custom-save");
    await settle(page);
    assert.equal((await customIds(page)).length, 2);
    await context.close();
});

test("edit and delete an added calculator; deleting removes its mark", async () => {
    const { context, page, problems } = await open();
    await page.click("#add-custom");
    await addCustom(page, { brand: "Acme", model: "SR4148", year: "1976" }, "owned");
    await settle(page);
    const [id] = await customIds(page);
    assert.equal(await page.locator(`#brand option[value="x:acme"]`).count(), 1);
    await page.click(`#list button[data-edit="${id}"]`);
    await page.waitForSelector("#custom-dialog[open]");
    assert.equal(await page.textContent("#custom-title"), "Edit calculator");
    assert.equal(await page.inputValue("#custom-year"), "1976");
    assert.equal(await page.isChecked('input[name="custom-status"][value="owned"]'), true);
    await addCustom(page, { model: "SR4148R", year: "1977" }, "wish");
    await settle(page);
    let data = await stored(page);
    assert.deepEqual(data.custom, { [id]: { b: "Acme", m: "SR4148R", y: 1977 } });
    assert.deepEqual(data.items, { [id]: "wish" });
    assert.equal(await firstTitle(page), "Acme SR4148R");
    assert.match(await page.locator("#list li .meta").first().textContent(), /^1977/);
    await page.click(`#list button[data-edit="${id}"]`);
    await page.click("#custom-delete");
    await settle(page);
    data = await stored(page);
    assert.deepEqual(data.custom, {});
    assert.deepEqual(data.items, {});
    assert.deepEqual(await stats(page), { owned: "0", wish: "0", total: total.toLocaleString("en-GB") });
    assert.equal(await page.locator(`#brand option[value="x:acme"]`).count(), 0);
    await assertClean(problems);
    await context.close();
});

test("added calculators travel in backups: merge adds and keeps, replace replaces, clear removes", async () => {
    const { context, page, problems } = await open();
    await page.click("#add-custom");
    await addCustom(page, { brand: "Commodore", model: "SR4148" }, "owned");
    await settle(page);
    const [mine] = await customIds(page);
    const backup = await exportFile(page);
    assert.deepEqual(backup.custom, { [mine]: { b: "Commodore", m: "SR4148" } });
    const other = { app: "calculator-inventory", schemaVersion: 2, items: { "u-other1": "wish", [mine]: "wish" },
        custom: { "u-other1": { b: "Brunsviga", m: "13RK", y: 1952, f: "Mechanical" }, [mine]: { b: "Changed", m: "Changed" } } };
    await importText(page, JSON.stringify(other));
    await page.waitForSelector("#import-review:not([hidden])");
    assert.match(await page.textContent("#import-summary-title"), /2 calculator\(s\) added by hand/);
    assert.match(await page.textContent("#import-summary"), /merge adds 1 and keeps all of yours/);
    await page.click("#import-merge");
    await settle(page);
    let data = await stored(page);
    assert.deepEqual(data.custom, { [mine]: { b: "Commodore", m: "SR4148" }, "u-other1": { b: "Brunsviga", m: "13RK", y: 1952, f: "Mechanical" } });
    assert.deepEqual(data.items, { [mine]: "owned", "u-other1": "wish" });
    assert.deepEqual(await stats(page), { owned: "1", wish: "1", total: (total + 2).toLocaleString("en-GB") });
    assert.ok(await page.locator('#form option[value="Mechanical"]').count() === 1);

    await importText(page, JSON.stringify(backup));
    await page.waitForSelector("#import-review:not([hidden])");
    await page.click("#import-replace");
    await settle(page);
    data = await stored(page);
    assert.deepEqual(data.custom, backup.custom);
    assert.deepEqual(data.items, backup.items);

    await page.click("#reset");
    await settle(page);
    data = await stored(page);
    assert.deepEqual([data.items, data.custom], [{}, {}]);
    assert.deepEqual(await stats(page), { owned: "0", wish: "0", total: total.toLocaleString("en-GB") });
    await assertClean(problems);
    await context.close();
});

test("invalid added calculators in an import are rejected and change nothing", async () => {
    const { context, page } = await open();
    const file = (custom) => JSON.stringify({ app: "calculator-inventory", schemaVersion: 2, items: {}, custom });
    const cases = [
        [JSON.stringify({ app: "calculator-inventory", schemaVersion: 2, items: {}, custom: [] }), /‘custom’ part is invalid/],
        [file({ "u-abcdef": { b: "", m: "X" } }), /Invalid added calculators: u-abcdef/],
        [file({ "u-abcdef": { b: "A", m: "x".repeat(61) } }), /Invalid added calculators/],
        [file({ "u-abcdef": { b: "A", m: "X", y: 1977.5 } }), /Invalid added calculators/],
        [file({ "u-abcdef": { b: "A", m: "X", f: 3 } }), /Invalid added calculators/],
        [file({ "12345": { b: "A", m: "X" } }), /Invalid added calculators: 12345/],
        [file({ "u-ab": { b: "A", m: "X" } }), /Invalid added calculators/],
        [file(Object.fromEntries(Array.from({ length: 2001 }, (_, i) => [`u-c${String(i).padStart(6, "0")}`, { b: "A", m: String(i) }]))), /Too many added/]
    ];
    for (const [text, pattern] of cases) {
        await importText(page, text);
        await page.waitForSelector('[data-banner="import"]');
        assert.match(await page.textContent('[data-banner="import"]'), pattern);
        assert.equal(await page.evaluate((k) => localStorage.getItem(k), KEY), null);
        await page.evaluate(() => document.querySelector('[data-banner="import"]').remove());
    }
    await context.close();
});

test("a version 1 collection is migrated: marks kept, written back as version 4 on the next change", async () => {
    const v1 = JSON.stringify({ schemaVersion: 1, updatedAt: "2026-12-24T12:00:00.000Z", items: { "m-curta-1": "owned" } });
    const init = { script: (a) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(a[0], a[1]); } }, arg: [KEY, v1] };
    const { context, page, problems } = await open({ init });
    assert.equal(await page.locator('[data-banner="stored"]').count(), 0);
    assert.equal((await stats(page)).owned, "1");
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), KEY), v1, "not rewritten just by opening");
    await page.click("#add-custom");
    await addCustom(page, { brand: "Facit", model: "C1-13" }, "owned");
    await settle(page);
    const data = await stored(page);
    assert.equal(data.schemaVersion, 4);
    assert.equal(data.items["m-curta-1"], "owned");
    assert.deepEqual(data.corrections, {});
    assert.equal(Object.keys(data.custom).length, 1);
    await assertClean(problems);
    await context.close();
});

test("a stored added calculator that is invalid is skipped and the original copied aside", async () => {
    const init = { script: (k) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1");
        localStorage.setItem(k, JSON.stringify({ schemaVersion: 2, items: { "u-good01": "owned", "u-bad001": "owned" },
            custom: { "u-good01": { b: "Facit", m: "C1-13" }, "u-bad001": { b: "Facit" } } })); } }, arg: KEY };
    const { context, page } = await open({ init });
    assert.match(await page.textContent('[data-banner="stored"]'), /1 invalid entry.*u-bad001/);
    assert.equal(await page.evaluate(() => window.CALCINV.state().catalogue.byId.get("u-good01").title), "Facit C1-13");
    assert.equal((await stats(page)).owned, "1");
    assert.match(await page.textContent("#stat-unknown"), /1 stored entry is not in this catalogue/);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes(".damaged.")).length), 1);
    await context.close();
});

test("two tabs: a calculator added in one appears in the other, and an edit there is kept", async () => {
    const { context, page } = await open();
    const other = await context.newPage();
    await other.goto(baseUrl);
    await other.waitForSelector("#list li");
    await page.click("#add-custom");
    await addCustom(page, { brand: "Commodore", model: "SR4148" }, "owned");
    await settle(page);
    const [id] = await customIds(page);
    await other.waitForFunction((i) => window.CALCINV.state().catalogue.byId.has(i), id);
    await other.waitForFunction(() => document.getElementById("stat-total").textContent !== "");
    await search(other, "sr4148");
    await other.click(`#list button[data-edit="${id}"]`);
    await addCustom(other, { year: "1976" });
    await settle(other);
    await page.waitForFunction((i) => window.CALCINV.state().catalogue.byId.get(i).year === 1976, id);
    assert.deepEqual((await stored(page)).custom[id], { b: "Commodore", m: "SR4148", y: 1976 });
    assert.equal((await stored(page)).items[id], "owned");
    await context.close();
});

test("without Web Locks, adding and deleting an added calculator settles without a warning", async () => {
    const init = { script: () => { Object.defineProperty(Navigator.prototype, "locks", { get() { return undefined; } }); } };
    const { context, page, problems } = await open({ init });
    await page.click("#add-custom");
    await addCustom(page, { brand: "Facit", model: "C1-13" }, "owned");
    await settle(page);
    const [id] = await customIds(page);
    await page.click(`#list button[data-edit="${id}"]`);
    await page.click("#custom-delete");
    await settle(page);
    await page.waitForFunction(() => window.CALCINV.state().unconfirmed.length === 0, null, { timeout: 10000 });
    assert.equal(await page.locator('[data-banner="save"]').count(), 0);
    assert.deepEqual((await stored(page)).custom, {});
    await assertClean(problems);
    await context.close();
});

test("the add form fits a small phone: no horizontal scroll, 44 px targets, 16 px inputs", async () => {
    const { context, page } = await open({ viewport: { width: 320, height: 568 } });
    await page.click("#add-custom");
    await page.waitForSelector("#custom-dialog[open]");
    const result = await page.evaluate(() => {
        const small = [];
        document.querySelectorAll("#custom-dialog button, #custom-dialog input[type=text], #custom-dialog .segmented span").forEach((node) => {
            const r = node.getBoundingClientRect();
            if (r.width === 0 && r.height === 0) { return; }
            if (r.height < 44 || r.width < 44) { small.push(node.id || node.textContent); }
        });
        const dialog = document.getElementById("custom-dialog").getBoundingClientRect();
        const fonts = Array.from(document.querySelectorAll("#custom-dialog input[type=text]")).map((n) => parseFloat(getComputedStyle(n).fontSize));
        return { small, minFont: Math.min(...fonts), overflow: dialog.right > window.innerWidth || dialog.left < 0,
            scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    assert.deepEqual(result.small, []);
    assert.ok(result.minFont >= 16);
    assert.equal(result.overflow, false);
    assert.equal(result.scroll, 0);
    await page.keyboard.press("Escape");
    assert.equal(await page.isHidden("#custom-dialog"), true);
    await context.close();
});

for (const viewport of [{ width: 320, height: 568 }, { width: 360, height: 780 }, { width: 375, height: 667 }, { width: 390, height: 844 }, PHONE,
    { width: 430, height: 932 }, { width: 915, height: 412 }, { width: 844, height: 390 }, { width: 1280, height: 800 }]) {
    test(`layout at ${viewport.width}x${viewport.height}: no horizontal scroll, 44 px targets, 16 px inputs`, async () => {
        const { context, page } = await open({ viewport, isMobile: viewport.width < 1000 });
        await search(page, "curta");
        await button(page, "m-curta-2", "wish").click();
        await settle(page);
        await search(page, "");
        const result = await page.evaluate(() => {
            const small = [];
            document.querySelectorAll("button, select, input[type=search], .segmented span, .links a, .nav-link").forEach((node) => {
                const r = node.getBoundingClientRect();
                if (r.width === 0 && r.height === 0) { return; }
                if (r.height < 44 || (node.tagName !== "A" && r.width < 44)) { small.push(node.id || node.className || node.textContent.slice(0, 20)); }
            });
            const fonts = Array.from(document.querySelectorAll("input[type=search], input[type=file], select, textarea")).map((n) => parseFloat(getComputedStyle(n).fontSize));
            return { scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth, small, minFont: Math.min(...fonts) };
        });
        assert.equal(result.scroll, 0);
        assert.deepEqual(result.small, []);
        assert.ok(result.minFont >= 16);
        await context.close();
    });
}

test("keyboard operation and accessible names", async () => {
    const { context, page } = await open({ isMobile: false });
    await search(page, "curta type ii");
    const own = button(page, "m-curta-2", "own");
    assert.equal(await own.evaluate((b) => b.textContent.replace(/\s+/g, " ").trim()), "Owned Curta Type II");
    await own.focus();
    await page.keyboard.press("Space");
    await settle(page);
    assert.equal(await own.getAttribute("aria-pressed"), "true");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.className), "wish");
    await page.keyboard.press("Enter");
    await settle(page);
    assert.deepEqual((await stored(page)).items, { "m-curta-2": "wish" });
    await context.close();
});

for (const colorScheme of ["light", "dark"]) {
    test(`text contrast is at least 4.5:1 in ${colorScheme} mode`, async () => {
        const { context, page } = await open({ colorScheme });
        await search(page, "curta");
        await button(page, "m-curta-1", "own").click();
        await button(page, "m-curta-2", "wish").click();
        await settle(page);
        const ratios = await page.evaluate(() => {
            const rgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number);
            const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
            const opaque = (b) => { const v = b.match(/[\d.]+/g); return v && (v.length < 4 || Number(v[3]) > 0); };
            const bgOf = (n) => { while (n) { const b = getComputedStyle(n).backgroundColor; if (opaque(b)) { return b; } n = n.parentElement; } return "rgb(255,255,255)"; };
            return Array.from(document.querySelectorAll(".name, .meta, .links a, .toggles button, #result-count, .note, h1"))
                .filter((n) => n.getClientRects().length)
                .map((n) => { const a = lum(rgb(getComputedStyle(n).color)), b = lum(rgb(bgOf(n))); return [n.className || n.tagName, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)]; });
        });
        const low = ratios.filter((r) => r[1] < 4.5);
        assert.deepEqual(low, []);
        await context.close();
    });
}

// ---------------------------------------------------------------------------
// Corrections to catalogue calculators (schema version 3), year search, links
// ---------------------------------------------------------------------------

test("every row has an Edit button; correcting a catalogue calculator keeps its brand, shows and stores only the differences", async () => {
    const { context, page, problems } = await open();
    await search(page, "HP 41C");
    const id = await idOf(page, "HP 41C");
    const original = await page.evaluate((i) => { const c = window.CALCINV.state().catalogue.byId.get(i); return { year: c.year, form: c.form }; }, id);
    assert.equal(await page.locator(`#list button[data-edit="${id}"]`).count(), 1);
    assert.equal(await page.locator("#list li button[data-edit]").count(), await page.locator("#list li").count());
    await page.click(`#list button[data-edit="${id}"]`);
    await page.waitForSelector("#custom-dialog[open]");
    assert.equal(await page.textContent("#custom-title"), "Edit calculator");
    assert.equal(await page.inputValue("#custom-brand"), "HP");
    assert.equal(await page.getAttribute("#custom-brand", "readonly"), "");
    assert.equal(await page.inputValue("#custom-model"), "41C");
    assert.equal(await page.inputValue("#custom-year"), String(original.year));
    assert.equal(await page.isHidden("#custom-delete"), true);
    assert.equal(await page.isHidden("#custom-restore"), true);
    assert.equal(await page.isChecked('input[name="custom-status"][value=""]'), true);
    // Saving unchanged stores nothing.
    await page.click("#custom-save");
    await settle(page);
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), KEY), null);
    // Correct the year and model and mark it owned; the type stays the catalogue's.
    await page.click(`#list button[data-edit="${id}"]`);
    await addCustom(page, { model: "41C (early)", year: "1980" }, "owned");
    await settle(page);
    let data = await stored(page);
    assert.equal(data.schemaVersion, 4);
    assert.deepEqual(data.corrections, { [id]: { m: "41C (early)", y: 1980 } });
    assert.deepEqual(data.items, { [id]: "owned" });
    assert.deepEqual(data.custom, {});
    assert.equal(await firstTitle(page), "HP 41C (early)");
    assert.match(await page.locator("#list li .meta").first().textContent(), /^1980 · .*corrected by you/);
    assert.match(await page.textContent("#stat-added"), /You corrected 1 catalogue calculator/);
    assert.equal(await page.evaluate((i) => window.CALCINV.state().catalogue.byId.get(i).form, id), original.form);
    // The decade filter follows the correction.
    await search(page, "");
    await page.selectOption("#decade", "1980");
    await page.check('input[name="status"][value="owned"]', { force: true });
    assert.deepEqual(await shownIds(page), [id]);
    // Kept after a reload; the form shows the catalogue values and offers to restore them.
    await page.reload();
    await page.waitForSelector("#list li");
    await search(page, "41C early");
    await page.click(`#list button[data-edit="${id}"]`);
    await page.waitForSelector("#custom-dialog[open]");
    assert.equal(await page.inputValue("#custom-year"), "1980");
    assert.match(await page.textContent("#custom-note"), new RegExp("Catalogue: HP 41C · " + original.year));
    assert.equal(await page.isVisible("#custom-restore"), true);
    await page.click("#custom-restore");
    await settle(page);
    data = await stored(page);
    assert.deepEqual(data.corrections, {});
    assert.deepEqual(data.items, { [id]: "owned" }, "restoring keeps the mark");
    assert.equal(await firstTitle(page), "HP 41C");
    assert.equal(await page.textContent("#stat-added"), "");
    // An empty year or type keeps the catalogue's values; the model is required.
    await page.click(`#list button[data-edit="${id}"]`);
    await addCustom(page, { model: "" });
    assert.match(await page.textContent("#custom-error"), /model/);
    await addCustom(page, { model: "41C", year: "", type: "" });
    await settle(page);
    assert.deepEqual((await stored(page)).corrections, {});
    await assertClean(problems);
    await context.close();
});

test("corrections travel in backups: merge adds and keeps, replace replaces, clear removes; invalid ones are rejected", async () => {
    const { context, page, problems } = await open();
    await search(page, "curta type ii");
    await page.click('#list button[data-edit="m-curta-2"]');
    await addCustom(page, { year: "1955" }, "wish");
    await settle(page);
    const backup = await exportFile(page);
    assert.deepEqual(backup.corrections, { "m-curta-2": { y: 1955 } });
    const other = { app: "calculator-inventory", schemaVersion: 3, items: {}, custom: {},
        corrections: { "m-curta-2": { y: 1960 }, "m-curta-1": { f: "Mechanical" } } };
    await importText(page, JSON.stringify(other));
    await page.waitForSelector("#import-review:not([hidden])");
    assert.match(await page.textContent("#import-summary-title"), /corrections to 2 catalogue calculator/);
    assert.match(await page.textContent("#import-summary"), /Corrections to catalogue calculators: merge adds 1 and keeps all of yours/);
    await page.click("#import-merge");
    await settle(page);
    assert.deepEqual((await stored(page)).corrections, { "m-curta-1": { f: "Mechanical" }, "m-curta-2": { y: 1955 } });
    await importText(page, JSON.stringify(backup));
    await page.waitForSelector("#import-review:not([hidden])");
    await page.click("#import-replace");
    await settle(page);
    assert.deepEqual((await stored(page)).corrections, backup.corrections);
    await page.click("#reset");
    await settle(page);
    assert.deepEqual((await stored(page)).corrections, {});

    const file = (corrections) => JSON.stringify({ app: "calculator-inventory", schemaVersion: 3, items: {}, custom: {}, corrections });
    const before = await page.evaluate((k) => localStorage.getItem(k), KEY);
    for (const [text, pattern] of [
        [JSON.stringify({ app: "calculator-inventory", schemaVersion: 3, items: {}, corrections: [] }), /‘corrections’ part is invalid/],
        [file({ "m-curta-1": {} }), /Invalid corrections: m-curta-1/],
        [file({ "m-curta-1": { y: 1500 } }), /Invalid corrections/],
        [file({ "m-curta-1": { m: "" } }), /Invalid corrections/],
        [file({ "m-curta-1": { f: "x".repeat(41) } }), /Invalid corrections/],
        [file({ "u-abcdef": { y: 1970 } }), /Invalid corrections: u-abcdef/],
        [file({ "bad id": { y: 1970 } }), /Invalid corrections/]
    ]) {
        await importText(page, text);
        await page.waitForSelector('[data-banner="import"]');
        assert.match(await page.textContent('[data-banner="import"]'), pattern);
        assert.equal(await page.evaluate((k) => localStorage.getItem(k), KEY), before);
        await page.evaluate(() => document.querySelector('[data-banner="import"]').remove());
    }
    await assertClean(problems);
    await context.close();
});

test("a version 2 collection is migrated to version 4 without changes to marks or added calculators", async () => {
    const v2 = JSON.stringify({ schemaVersion: 2, updatedAt: "2026-12-26T12:00:00.000Z", items: { "m-curta-1": "owned", "u-good01": "wish" },
        custom: { "u-good01": { b: "Facit", m: "C1-13" } } });
    const init = { script: (a) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(a[0], a[1]); } }, arg: [KEY, v2] };
    const { context, page, problems } = await open({ init });
    assert.equal(await page.locator('[data-banner="stored"]').count(), 0);
    assert.deepEqual(await stats(page), { owned: "1", wish: "1", total: (total + 1).toLocaleString("en-GB") });
    await search(page, "curta type ii");
    await button(page, "m-curta-2", "own").click();
    await settle(page);
    const data = await stored(page);
    assert.equal(data.schemaVersion, 4);
    assert.deepEqual(data.items, { "m-curta-1": "owned", "m-curta-2": "owned", "u-good01": "wish" });
    assert.deepEqual(data.custom, { "u-good01": { b: "Facit", m: "C1-13" } });
    assert.deepEqual(data.corrections, {});
    await assertClean(problems);
    await context.close();
});

test("two tabs, and without Web Locks: a correction made in one tab appears in the other and settles", async () => {
    const init = { script: () => { Object.defineProperty(Navigator.prototype, "locks", { get() { return undefined; } }); } };
    const { context, page, problems } = await open({ init });
    const other = await context.newPage();
    await other.goto(baseUrl);
    await other.waitForSelector("#list li");
    await search(page, "curta type ii");
    await page.click('#list button[data-edit="m-curta-2"]');
    await addCustom(page, { type: "Hand-cranked" });
    await settle(page);
    await other.waitForFunction(() => window.CALCINV.state().catalogue.byId.get("m-curta-2").form === "Hand-cranked");
    await page.waitForFunction(() => window.CALCINV.state().unconfirmed.length === 0, null, { timeout: 10000 });
    assert.equal(await page.locator('[data-banner="save"]').count(), 0);
    assert.deepEqual((await stored(page)).corrections, { "m-curta-2": { f: "Hand-cranked" } });
    await assertClean(problems);
    await context.close();
});

test("the add form offers a web search for the year once brand and model are filled in", async () => {
    const { context, page, problems } = await open();
    await page.click("#add-custom");
    await page.waitForSelector("#custom-dialog[open]");
    assert.equal(await page.isHidden("#custom-year-search"), true);
    await page.fill("#custom-brand", "commodore");
    await page.fill("#custom-model", "SR-4148");
    const link = page.locator("#custom-year-search a");
    assert.equal(await link.getAttribute("href"), "https://www.google.com/search?q=Commodore%20SR-4148%20calculator%20year%20introduced");
    assert.equal(await link.getAttribute("target"), "_blank");
    await page.fill("#custom-model", "");
    assert.equal(await page.isHidden("#custom-year-search"), true);
    await page.click("#custom-cancel");
    await assertClean(problems);
    await context.close();
});

test("in the app installed on Android, links are Android intents that open the browser app", async () => {
    const intent = await (async () => {
        const { context, page } = await open();
        const result = await page.evaluate(() => window.CALCINV.Platform.intent("https://www.ebay.com/sch/i.html?_nkw=HP%2041C%20calculator"));
        // In a normal browser tab, links stay plain addresses that open in a new tab.
        assert.equal(await page.getAttribute("#author a", "target"), "_blank");
        // The contact buttons under the repository link: a new issue on GitHub and an email.
        assert.deepEqual(await page.$$eval("#contact a", (as) => as.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("target")])),
            [["Create an issue ↗ on GitHub (opens another website)", "https://github.com/jwvdvuurst/calculator-inventory/issues/new", "_blank"],
                ["Email jwvdvuurst@gmail.com", "mailto:jwvdvuurst@gmail.com", null]]);
        await context.close();
        return result;
    })();
    assert.equal(intent, "intent://www.ebay.com/sch/i.html?_nkw=HP%2041C%20calculator#Intent;scheme=https;action=android.intent.action.VIEW;" +
        "category=android.intent.category.BROWSABLE;S.browser_fallback_url=https%3A%2F%2Fwww.ebay.com%2Fsch%2Fi.html%3F_nkw%3DHP%252041C%2520calculator;end");
    const init = { script: () => {
        Object.defineProperty(Navigator.prototype, "userAgent", { get() { return "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131.0 Mobile Safari/537.36"; } });
        const real = window.matchMedia.bind(window);
        window.matchMedia = (q) => (q === "(display-mode: standalone)" ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : real(q));
    } };
    const { context, page, problems } = await open({ init });
    await search(page, "HP 41C");
    const id = await idOf(page, "HP 41C");
    await button(page, id, "wish").click();
    await settle(page);
    const links = await page.$$eval("#list li:first-child .links a", (as) => as.map((a) => [a.getAttribute("href"), a.getAttribute("target")]));
    assert.equal(links.length, 3);
    assert.ok(links.every(([href, target]) => href.startsWith("intent://") && href.endsWith(";end") && target === null), JSON.stringify(links));
    assert.match(await page.getAttribute("#author a", "href"), /^intent:\/\/github\.com\/jwvdvuurst\/calculator-inventory#Intent;scheme=https;/);
    assert.equal(await page.getAttribute("#author a", "target"), null);
    assert.match(await page.getAttribute("#contact a >> nth=0", "href"), /^intent:\/\/github\.com\/jwvdvuurst\/calculator-inventory\/issues\/new#Intent;/);
    assert.equal(await page.getAttribute("#contact a >> nth=1", "href"), "mailto:jwvdvuurst@gmail.com");
    await assertClean(problems);
    await context.close();
});

test("export list: owned and wishlist as text, by brand and model, with year and type; corrections used; unknown ids listed", async () => {
    const seed = JSON.stringify({ schemaVersion: 3, items: { "m-curta-1": "owned", "u-good01": "owned", "m-curta-2": "wish", "999999": "owned" },
        custom: { "u-good01": { b: "Acme", m: "X1" } }, corrections: { "m-curta-1": { y: 1950 } } });
    const init = { script: (a) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(a[0], a[1]); } }, arg: [KEY, seed] };
    const { context, page, problems } = await open({ init });
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-list-download")]);
    assert.match(download.suggestedFilename(), /^calculator-list-\d{4}-\d{2}-\d{2}\.txt$/);
    const text = fs.readFileSync(await download.path(), "utf8");
    const c = await page.evaluate(() => ["m-curta-1", "m-curta-2"].map((id) => window.CALCINV.state().catalogue.byId.get(id))
        .map((x) => ({ title: x.title, year: x.yearText, form: x.form })));
    const line = (x) => [x.title, x.year || "year unknown"].concat(x.form ? [x.form] : []).join(" — ");
    assert.equal(c[0].year, "1950", "the correction is used");
    const lines = text.split("\n");
    assert.match(lines[0], /^Calculator collection, \d{1,2} [A-Z][a-z]+ \d{4}$/);
    assert.deepEqual(lines.slice(1), ["", "Owned (2)", "=========", "Acme X1 — year unknown", line(c[0]), "",
        "Wishlist (1)", "============", line(c[1]), "", "Not in this catalogue (1)", "999999", ""]);
    assert.match(await page.textContent('[data-banner="export"]'), /List made: calculator-list-/);
    // An empty collection still gives a readable file.
    const empty = await page.evaluate(() => window.CALCINV.Transfer.listText(window.CALCINV.Collection.empty(),
        window.CALCINV.state().catalogue, new Date(2026, 11, 27)));
    assert.equal(empty, "Calculator collection, 27 December 2026\n\nOwned (0)\n=========\n(none)\n\nWishlist (0)\n============\n(none)\n");
    await assertClean(problems);
    await context.close();
});

// ---------------------------------------------------------------------------
// The user's own details (schema version 4), entry filter, backup reminder
// ---------------------------------------------------------------------------

const seeded = (value, extra) => ({ script: (a) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1");
    localStorage.setItem(a[0], a[1]); if (a[2]) { localStorage.setItem("calcinv.lastbackup.v1", a[2]); } } }, arg: [KEY, value, extra || null] });

async function fillDetails(page, d) {
    for (const [field, value] of Object.entries(d)) {
        if (field === "works") { await page.check(`input[name="d-works"][value="${value}"]`, { force: true }); }
        else if (field === "prio") { await page.check(`input[name="d-prio"][value="${value}"]`, { force: true }); }
        else { await page.fill(`#d-${field}`, value); }
    }
}

test("details for an owned and a wished calculator: stored, shown, counted, filtered, kept per status, removed when emptied", async () => {
    const { context, page, problems } = await open();
    await search(page, "HP 41C");
    const id = await idOf(page, "HP 41C");
    await page.click(`#list button[data-edit="${id}"]`);
    await page.waitForSelector("#custom-dialog[open]");
    assert.equal(await page.isHidden("#owned-details"), true, "no mark: no copy details");
    await page.check('input[name="custom-status"][value="owned"]', { force: true });
    assert.equal(await page.isVisible("#owned-details"), true);
    assert.equal(await page.isHidden("#wish-details"), true);
    // Invalid values are refused with a message; nothing is stored.
    for (const [d, pattern] of [[{ qty: "0" }, /number owned/], [{ qty: "x" }, /number owned/], [{ qty: "", price: "12.345" }, /amount/], [{ price: "abc" }, /amount/]]) {
        await fillDetails(page, d);
        await page.click("#custom-save");
        assert.match(await page.textContent("#custom-error"), pattern);
    }
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), KEY), null);
    await fillDetails(page, { qty: "2", cond: "Good", works: "yes", serial: " 1234A ", date: "2024-05-01", price: "€ 45,50", from: "Marktplaats",
        note: "Line one\n\n\n  Line   two  " });
    await page.click("#custom-save");
    await settle(page);
    let data = await stored(page);
    assert.equal(data.schemaVersion, 4);
    assert.deepEqual(data.details, { [id]: { q: 2, c: "Good", w: "yes", s: "1234A", d: "2024-05-01", p: 45.5, f: "Marktplaats", t: "Line one\n\nLine two" } });
    assert.deepEqual(data.corrections, {}, "details alone are not a correction");
    assert.deepEqual(data.items, { [id]: "owned" });
    assert.equal(await page.locator("#list li .meta.extra").first().textContent(), "2 owned · Good · works · note");
    assert.match(await page.textContent("#stat-added"), /Counting duplicates you own 2 calculators/);
    assert.equal((await stats(page)).owned, "1");
    // The entries filter finds it.
    await search(page, "");
    await page.selectOption("#entries", "details");
    assert.deepEqual(await shownIds(page), [id]);
    // Reopened: the values are back; as a wish, the wishlist fields show and the copy details are kept.
    await page.click(`#list button[data-edit="${id}"]`);
    await page.waitForSelector("#custom-dialog[open]");
    assert.deepEqual(await Promise.all(["qty", "cond", "serial", "date", "price", "from", "note"].map((f) => page.inputValue(`#d-${f}`))),
        ["2", "Good", "1234A", "2024-05-01", "45.50", "Marktplaats", "Line one\n\nLine two"]);
    assert.equal(await page.isChecked('input[name="d-works"][value="yes"]'), true);
    await page.check('input[name="custom-status"][value="wish"]', { force: true });
    assert.equal(await page.isVisible("#wish-details"), true);
    assert.equal(await page.isHidden("#owned-details"), true);
    await fillDetails(page, { prio: "1", max: "60" });
    await page.click("#custom-save");
    await settle(page);
    data = await stored(page);
    assert.deepEqual(data.details[id], { q: 2, c: "Good", w: "yes", s: "1234A", d: "2024-05-01", p: 45.5, f: "Marktplaats", r: 1, x: 60, t: "Line one\n\nLine two" });
    assert.equal(await page.locator("#list li .meta.extra").first().textContent(), "high priority · up to €60.00 · note");
    assert.equal(await page.textContent("#stat-added"), "", "duplicates count only when owned");
    // Emptying every field removes the details.
    await page.click(`#list button[data-edit="${id}"]`);
    await page.waitForSelector("#custom-dialog[open]");
    await page.check('input[name="custom-status"][value="owned"]', { force: true });
    await fillDetails(page, { qty: "", cond: "", works: "", serial: "", date: "", price: "", from: "", note: "" });
    await page.check('input[name="custom-status"][value="wish"]', { force: true });
    await fillDetails(page, { prio: "", max: "" });
    await page.click("#custom-save");
    await settle(page);
    assert.deepEqual((await stored(page)).details, {});
    assert.equal(await page.locator("#list li .meta.extra").first().isHidden(), true);
    await assertClean(problems);
    await context.close();
});

test("details of an added calculator are saved with it and deleted with it; the entries filter shows added and corrected ones", async () => {
    const { context, page, problems } = await open();
    await page.click("#add-custom");
    await page.waitForSelector("#custom-dialog[open]");
    assert.equal(await page.isVisible("#owned-details"), true, "a new calculator starts as owned");
    await fillDetails(page, { qty: "3", price: "10" });
    await addCustom(page, { brand: "Acme", model: "X1" });
    await settle(page);
    const [id] = await customIds(page);
    assert.deepEqual((await stored(page)).details, { [id]: { q: 3, p: 10 } });
    await search(page, "curta type ii");
    await page.click('#list button[data-edit="m-curta-2"]');
    await addCustom(page, { year: "1955" });
    await settle(page);
    await search(page, "");
    await page.selectOption("#entries", "added");
    assert.deepEqual(await shownIds(page), [id]);
    await page.selectOption("#entries", "corrected");
    assert.deepEqual(await shownIds(page), ["m-curta-2"]);
    await page.selectOption("#entries", "added");
    await page.click(`#list button[data-edit="${id}"]`);
    await page.click("#custom-delete");
    await settle(page);
    const data = await stored(page);
    assert.deepEqual([data.custom, data.items, data.details], [{}, {}, {}]);
    await assertClean(problems);
    await context.close();
});

test("export list shows the details; details travel in backups; invalid details are rejected", async () => {
    const v4 = JSON.stringify({ schemaVersion: 4, updatedAt: "2026-12-27T10:00:00.000Z", items: { "m-curta-1": "owned", "m-curta-2": "wish" }, custom: {}, corrections: {},
        details: { "m-curta-1": { q: 2, c: "Very good", w: "partly", s: "12345", d: "2025-03-08", p: 450, f: "Auction", t: "Box and manual" },
            "m-curta-2": { r: 2, x: 800 } } });
    const { context, page, problems } = await open({ init: seeded(v4, "2026-12-27T11:00:00.000Z") });
    const text = await page.evaluate(() => window.CALCINV.Transfer.listText(window.CALCINV.state().collection, window.CALCINV.state().catalogue, new Date(2026, 11, 27)));
    const [one, two] = await page.evaluate(() => ["m-curta-1", "m-curta-2"].map((i) => window.CALCINV.state().catalogue.byId.get(i).title));
    assert.match(text, new RegExp(one + " — .* — 2 owned\n    Very good, partly works, serial 12345\n    Bought on 8 March 2025 for €450\\.00 from Auction\n    Note: Box and manual\n"));
    assert.match(text, new RegExp(two + " — .*\n    medium priority, up to €800\\.00\n"));
    // Backups: merge adds and keeps, replace replaces.
    const backup = await exportFile(page);
    assert.deepEqual(backup.details, JSON.parse(v4).details);
    const other = { app: "calculator-inventory", schemaVersion: 4, items: {}, custom: {}, corrections: {},
        details: { "m-curta-1": { c: "Poor" }, "08944": { t: "Seen at a fair" } } };
    await importText(page, JSON.stringify(other));
    await page.waitForSelector("#import-review:not([hidden])");
    assert.match(await page.textContent("#import-summary-title"), /your details for 2 calculator/);
    assert.match(await page.textContent("#import-summary"), /Your details: merge adds them for 1 calculator\(s\) and keeps all of yours/);
    await page.click("#import-merge");
    await settle(page);
    assert.deepEqual((await stored(page)).details, Object.assign({ "08944": { t: "Seen at a fair" } }, JSON.parse(v4).details));
    await importText(page, JSON.stringify(other));
    await page.waitForSelector("#import-review:not([hidden])");
    await page.click("#import-replace");
    await settle(page);
    assert.deepEqual((await stored(page)).details, other.details);
    const file = (details) => JSON.stringify({ app: "calculator-inventory", schemaVersion: 4, items: {}, details });
    const before = await page.evaluate((k) => localStorage.getItem(k), KEY);
    for (const [bad, pattern] of [
        [JSON.stringify({ app: "calculator-inventory", schemaVersion: 4, items: {}, details: [] }), /‘details’ part is invalid/],
        [file({ "m-curta-1": {} }), /Invalid details: m-curta-1/],
        [file({ "m-curta-1": { q: 1 } }), /Invalid details/],
        [file({ "m-curta-1": { q: 100 } }), /Invalid details/],
        [file({ "m-curta-1": { w: "maybe" } }), /Invalid details/],
        [file({ "m-curta-1": { d: "2025-02-30" } }), /Invalid details/],
        [file({ "m-curta-1": { p: -1 } }), /Invalid details/],
        [file({ "m-curta-1": { p: 1.005 } }), /Invalid details/],
        [file({ "m-curta-1": { r: 4 } }), /Invalid details/],
        [file({ "m-curta-1": { t: "x".repeat(1001) } }), /Invalid details/],
        [file({ "m-curta-1": { z: 1 } }), /Invalid details/],
        [file({ "bad id": { c: "Good" } }), /Invalid details/]
    ]) {
        await importText(page, bad);
        await page.waitForSelector('[data-banner="import"]');
        assert.match(await page.textContent('[data-banner="import"]'), pattern, bad);
        assert.equal(await page.evaluate((k) => localStorage.getItem(k), KEY), before);
        await page.evaluate(() => document.querySelector('[data-banner="import"]').remove());
    }
    await assertClean(problems);
    await context.close();
});

test("a version 3 collection is migrated to version 4 with its corrections kept", async () => {
    const v3 = JSON.stringify({ schemaVersion: 3, items: { "m-curta-1": "owned" }, custom: {}, corrections: { "m-curta-1": { y: 1950 } } });
    const { context, page, problems } = await open({ init: seeded(v3) });
    assert.equal(await page.locator('[data-banner="stored"]').count(), 0);
    await search(page, "curta type ii");
    await button(page, "m-curta-2", "wish").click();
    await settle(page);
    const data = await stored(page);
    assert.equal(data.schemaVersion, 4);
    assert.deepEqual(data.corrections, { "m-curta-1": { y: 1950 } });
    assert.deepEqual(data.details, {});
    await assertClean(problems);
    await context.close();
});

test("backup reminder: shown when there is data and no recent backup since a change; a backup clears it", async () => {
    // Empty collection: no reminder.
    let { context, page, problems } = await open();
    assert.equal(await page.locator('[data-banner="backup"]').count(), 0);
    assert.equal(await page.textContent("#backup-status"), "No backup made on this device yet.");
    await context.close();
    // Data and never a backup: reminder; "Later" hides it; a backup removes it and is remembered.
    const data = JSON.stringify({ schemaVersion: 4, updatedAt: "2026-12-01T10:00:00.000Z", items: { "m-curta-1": "owned" } });
    ({ context, page, problems } = await open({ init: seeded(data) }));
    assert.match(await page.textContent('[data-banner="backup"]'), /not made a backup on this device yet/);
    await page.click('[data-banner="backup"] button:has-text("Later")');
    assert.equal(await page.locator('[data-banner="backup"]').count(), 0);
    await exportFile(page);
    assert.match(await page.textContent("#backup-status"), /^Last backup on this device: .* \(today\), downloaded\. The app cannot check/);
    await page.reload();
    await page.waitForSelector("#list li");
    assert.equal(await page.locator('[data-banner="backup"]').count(), 0);
    await assertClean(problems);
    await context.close();
    // An old backup and a change since: reminder with the age. An old backup without a change since: none.
    const old = new Date(Date.now() - 40 * 86400000).toISOString();
    const changed = JSON.stringify({ schemaVersion: 4, updatedAt: new Date(Date.now() - 86400000).toISOString(), items: { "m-curta-1": "owned" } });
    ({ context, page } = await open({ init: seeded(changed, old) }));
    assert.match(await page.textContent('[data-banner="backup"]'), /last backup is 40 days old/);
    assert.match(await page.textContent("#backup-status"), /\(40 days ago\)/);
    await context.close();
    const unchanged = JSON.stringify({ schemaVersion: 4, updatedAt: new Date(Date.now() - 50 * 86400000).toISOString(), items: { "m-curta-1": "owned" } });
    ({ context, page } = await open({ init: seeded(unchanged, old) }));
    assert.equal(await page.locator('[data-banner="backup"]').count(), 0);
    await context.close();
});

// Size limit, storage emptied by another page, saved-copy cap and the pre-update copy -------------------

const KEYS = (page, part) => page.evaluate((p) => Object.keys(localStorage).filter((k) => k.includes(p)).sort(), part);
const raw = (page, key = KEY) => page.evaluate((k) => localStorage.getItem(k), key);

for (const [label, ch] of [["characters", "\""], ["bytes", "\u20ac"]]) {
    test(`the largest collection the limits allow is stored, exported and imported again (worst case in ${label})`, async () => {
        const first = await open();
        const limits = await sizeLimits(first.page);
        const size = await first.page.evaluate(buildLarge, { target: limits.state, ch, key: KEY });
        assert.ok(size <= limits.state && size > limits.state - 25, `size ${size}`);
        await first.page.reload();
        await first.page.waitForSelector("#list li");
        assert.equal(await first.page.locator('[data-banner="stored"]').count(), 0);
        const original = await raw(first.page);
        const [download] = await Promise.all([first.page.waitForEvent("download"), first.page.click("#export-download")]);
        assert.doesNotMatch(download.suggestedFilename(), /too-large/);
        const text = fs.readFileSync(await download.path(), "utf8");
        assert.ok(text.length <= limits.chars, `${text.length} characters`);
        assert.ok(Buffer.byteLength(text) <= limits.bytes, `${Buffer.byteLength(text)} bytes`);
        await assertClean(first.problems);
        await first.context.close();

        const { context, page, problems } = await open();
        await importText(page, text);
        await page.waitForSelector("#import-review:not([hidden])");
        await page.click("#import-replace");
        await settle(page);
        assert.deepEqual(storedBody(await raw(page)), storedBody(original));
        await assertClean(problems);
        await context.close();
    });
}

test("changes that would grow the collection past the size limit are refused; shrinking it is allowed", async () => {
    const { context, page, problems } = await open();
    const limits = await sizeLimits(page);
    await page.evaluate(buildLarge, { target: limits.state, ch: "a", key: KEY, extra: true });
    await page.reload();
    await page.waitForSelector("#list li");
    const full = await raw(page);
    await search(page, "curta");
    await button(page, "m-curta-2", "wish").click();
    await page.waitForSelector('[data-banner="size"]');
    assert.match(await page.textContent('[data-banner="size"]'), /most this app can store.*Nothing was changed/);
    assert.equal(await button(page, "m-curta-2", "wish").getAttribute("aria-pressed"), "false");
    assert.equal(await raw(page), full);
    // Removing the note of m-curta-1 makes the collection smaller: allowed.
    await page.click('#list button[data-edit="m-curta-1"]');
    await page.waitForSelector("#custom-dialog[open]");
    await page.fill("#d-note", "");
    await page.click("#custom-save");
    await settle(page);
    assert.equal(JSON.parse(await raw(page)).details["m-curta-1"], undefined);
    // A 1,000-character note would now go over the limit: refused, the form stays open.
    await page.click('#list button[data-edit="m-curta-1"]');
    await page.waitForSelector("#custom-dialog[open]");
    await page.fill("#d-note", "b".repeat(1000));
    await page.click("#custom-save");
    assert.match(await page.textContent("#custom-error"), /most this app can store/);
    assert.equal(await page.isVisible("#custom-dialog"), true);
    assert.equal(JSON.parse(await raw(page)).details["m-curta-1"], undefined);
    await page.keyboard.press("Escape");
    await assertClean(problems);
    await context.close();
});

test("stored data over the size limit still loads; its backup is downloaded but marked too large to import", async () => {
    const { context, page, problems } = await open();
    const limits = await sizeLimits(page);
    await page.evaluate(buildLarge, { target: limits.state + 5000, ch: "a", key: KEY, extra: true });
    await page.reload();
    await page.waitForSelector("#list li");
    assert.equal(await page.locator('[data-banner="stored"]').count(), 0);
    assert.equal((await stats(page)).owned, "1");
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-download")]);
    assert.match(download.suggestedFilename(), /-too-large\.json$/);
    assert.match(await page.textContent('[data-banner="export"]'), /than this version of the app can import/);
    assert.equal(await page.textContent("#backup-status"), "No backup made on this device yet.");
    await assertClean(problems);
    await context.close();
});

test("storage emptied by another page: the collection stays shown, a copy is saved, saving stops until restored", async () => {
    const { context, page, problems } = await open();
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    const other = await context.newPage();
    await other.goto(baseUrl);
    await other.evaluate(() => localStorage.clear());
    await page.waitForSelector('[data-banner="stored"]');
    assert.match(await page.textContent('[data-banner="stored"]'), /removed by another page.*a copy .*is saved under Manage.*Saving is off/);
    assert.equal((await stats(page)).owned, "1");
    const copies = await KEYS(page, ".cleared.");
    assert.equal(copies.length, 1);
    assert.deepEqual(JSON.parse(await raw(page, copies[0])).items, { "m-curta-1": "owned" });
    assert.equal(await page.isVisible("#recovery"), true);
    assert.match(await page.textContent("#recovery-pick"), /Removed by another page/);
    // Changes made now are not saved, but are kept in the window and restored with the rest.
    await button(page, "m-curta-2", "wish").click();
    await settle(page);
    assert.equal(await raw(page), null);
    await page.click('[data-banner="stored"] button:has-text("Restore it")');
    await settle(page);
    assert.deepEqual(JSON.parse(await raw(page)).items, { "m-curta-1": "owned", "m-curta-2": "wish" });
    assert.match(await page.textContent('[data-banner="stored"]'), /restored/);
    await other.waitForFunction(() => document.getElementById("stat-owned").textContent === "1");
    await assertClean(problems);
    await context.close();
});

test("storage emptied by another page: leave it empty, or find that something was stored meanwhile", async () => {
    let { context, page, problems } = await open();
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    let other = await context.newPage();
    await other.goto(baseUrl);
    await other.evaluate((k) => localStorage.removeItem(k), KEY);
    await page.waitForSelector('[data-banner="stored"] button:has-text("Leave it empty")');
    await page.click('[data-banner="stored"] button:has-text("Leave it empty")');
    assert.equal((await stats(page)).owned, "0");
    await button(page, "m-curta-2", "wish").click();
    await settle(page);
    assert.deepEqual(JSON.parse(await raw(page)).items, { "m-curta-2": "wish" });
    assert.equal((await KEYS(page, ".cleared.")).length, 1, "the removed collection stays saved");
    await assertClean(problems);
    await context.close();

    // Restore never overwrites a collection stored after the removal (written here by this page itself,
    // so no storage event announces it).
    ({ context, page, problems } = await open());
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    other = await context.newPage();
    await other.goto(baseUrl);
    await other.evaluate(() => localStorage.clear());
    await page.waitForSelector('[data-banner="stored"] button:has-text("Restore it")');
    const newer = JSON.stringify({ schemaVersion: 4, updatedAt: "2026-12-28T12:00:00.000Z", items: { "m-curta-2": "wish" } });
    await page.evaluate((a) => localStorage.setItem(a[0], a[1]), [KEY, newer]);
    await page.click('[data-banner="stored"] button:has-text("Restore it")');
    await settle(page);
    assert.match(await page.textContent('[data-banner="stored"]'), /stored in the meantime, so the removed collection was not restored/);
    assert.deepEqual(JSON.parse(await raw(page)).items, { "m-curta-2": "wish" });
    assert.deepEqual(await stats(page), { owned: "0", wish: "1", total: total.toLocaleString("en-GB") });
    await assertClean(problems);
    await context.close();
});

test("at most 3 saved copies of a kind: no copy is deleted without the user, and deleting one lets saving go on", async () => {
    const init = { script: (k) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1");
        ["01", "02", "03"].forEach((d) => localStorage.setItem(k + ".damaged.2026-01-" + d + "T00:00:00.000Z", "{old " + d));
        localStorage.setItem(k, "{broken"); } }, arg: KEY };
    const { context, page, problems } = await open({ init });
    assert.match(await page.textContent('[data-banner="stored"]'), /could not be copied aside.*Already 3 copies/);
    assert.equal(await page.locator('[data-banner="stored"] button:has-text("Start with an empty collection")').count(), 1);
    assert.equal((await KEYS(page, ".damaged.")).length, 3);
    assert.equal(await raw(page), "{broken");
    // Declining the confirmation deletes nothing.
    page.removeAllListeners("dialog");
    page.once("dialog", (d) => d.dismiss());
    await page.selectOption("#recovery-pick", KEY + ".damaged.2026-01-01T00:00:00.000Z");
    await page.click("#recovery-delete");
    assert.equal((await KEYS(page, ".damaged.")).length, 3);
    page.on("dialog", (d) => d.accept());
    await page.selectOption("#recovery-pick", KEY + ".damaged.2026-01-01T00:00:00.000Z");
    await page.click("#recovery-delete");
    const keys = await KEYS(page, ".damaged.");
    assert.equal(keys.length, 3);
    assert.ok(!keys.includes(KEY + ".damaged.2026-01-01T00:00:00.000Z"));
    assert.deepEqual((await Promise.all(keys.map((k) => raw(page, k)))).sort(), ["{broken", "{old 02", "{old 03"]);
    assert.match(await page.textContent('[data-banner="stored"]'), /a copy stays saved under Manage/);
    await page.click('[data-banner="stored"] button:has-text("Start with an empty collection")');
    await settle(page);
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    assert.deepEqual(JSON.parse(await raw(page)).items, { "m-curta-1": "owned" });
    await assertClean(problems);
    await context.close();
});

test("before data is first saved in a new schema version, the old record is kept; the copy goes after saves on 3 days", async () => {
    const v3 = JSON.stringify({ schemaVersion: 3, items: { "m-curta-1": "owned" }, custom: {}, corrections: {} });
    const init = { script: (a) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1");
        localStorage.setItem(a[0], a[1]); localStorage.setItem(a[0] + ".pre-v3", "an older copy"); } }, arg: [KEY, v3] };
    const { context, page, problems } = await open({ init });
    const today = new Date().toISOString().slice(0, 10);
    assert.equal(await raw(page), v3, "not rewritten just by opening");
    await search(page, "curta");
    await button(page, "m-curta-2", "wish").click();
    await settle(page);
    assert.equal(JSON.parse(await raw(page)).schemaVersion, 4);
    assert.equal(await raw(page, KEY + ".pre-v4"), v3);
    assert.deepEqual(await KEYS(page, ".pre-v"), [KEY + ".pre-v4", KEY + ".pre-v4.saves"], "only the latest copy is kept");
    assert.equal(await raw(page, KEY + ".pre-v4.saves"), "1:" + today);
    assert.match(await page.textContent("#recovery-pick"), /Before the update to storage format 4/);
    const saveAfterReload = async () => {
        await page.reload();
        await page.waitForSelector("#list li");
        await search(page, "curta");
        await button(page, "m-curta-2", "wish").click();
        await settle(page);
    };
    await saveAfterReload(); // the same day: not counted again
    assert.equal(await raw(page, KEY + ".pre-v4.saves"), "1:" + today);
    await page.evaluate((k) => localStorage.setItem(k, "1:2000-01-01"), KEY + ".pre-v4.saves");
    await saveAfterReload(); // a second day
    assert.equal(await raw(page, KEY + ".pre-v4.saves"), "2:" + today);
    assert.equal(await raw(page, KEY + ".pre-v4"), v3);
    await page.evaluate((k) => localStorage.setItem(k, "2:2000-01-02"), KEY + ".pre-v4.saves");
    await saveAfterReload(); // a third day: the copy goes
    assert.deepEqual(await KEYS(page, ".pre-v"), []);
    await assertClean(problems);
    await context.close();
});

test("no room for the pre-update copy: saving stops until the user continues without it", async () => {
    const v3 = JSON.stringify({ schemaVersion: 3, items: { "m-curta-1": "owned" }, custom: {}, corrections: {} });
    const init = { script: (a) => {
        if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(a[0], a[1]); }
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
            if (String(key).endsWith(".pre-v4")) { throw new DOMException("The quota has been exceeded.", "QuotaExceededError"); }
            return setItem.call(this, key, value);
        };
    }, arg: [KEY, v3] };
    const { context, page, problems } = await open({ init });
    await search(page, "curta");
    await button(page, "m-curta-2", "wish").click();
    await settle(page);
    assert.match(await page.textContent('[data-banner="stored"]'), /not enough room for that copy. Saving is off/);
    assert.equal(await raw(page), v3);
    await page.click('[data-banner="stored"] button:has-text("Continue without a copy")');
    await settle(page);
    const data = JSON.parse(await raw(page));
    assert.equal(data.schemaVersion, 4);
    assert.deepEqual(data.items, { "m-curta-1": "owned", "m-curta-2": "wish" });
    assert.deepEqual(await KEYS(page, ".pre-v"), []);
    await assertClean(problems);
    await context.close();
});

// Findings of the adversarial review of 2026-12-28 (R1 to R4 reproduced them before the fixes) ---------------------

test("while a removed collection is shown, another window's write does not replace it silently, even when no copy could be made", async () => {
    const init = { script: (k) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1");
        ["01", "02", "03"].forEach((d) => localStorage.setItem(k + ".cleared.2026-01-" + d + "T00:00:00.000Z", "old " + d)); } }, arg: KEY };
    const { context, page, problems } = await open({ init });
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    const other = await context.newPage();
    await other.goto(baseUrl);
    await other.evaluate((k) => localStorage.removeItem(k), KEY);
    await page.waitForSelector('[data-banner="stored"]');
    assert.match(await page.textContent('[data-banner="stored"]'), /a copy could not be saved.*Already 3 copies/);
    // A fresh window (for example the installed app opened from the home screen) starts empty and saves a mark.
    const fresh = await context.newPage();
    await fresh.goto(baseUrl);
    await fresh.waitForSelector("#list li");
    await search(fresh, "curta");
    await button(fresh, "m-curta-2", "wish").click();
    await settle(fresh);
    await page.waitForFunction(() => /Another window stored a collection/.test(document.querySelector('[data-banner="stored"]').textContent));
    assert.equal(await page.evaluate(() => window.CALCINV.state().lock), "cleared");
    assert.deepEqual(await stats(page), { owned: "1", wish: "0", total: total.toLocaleString("en-GB") });
    const [download] = await Promise.all([page.waitForEvent("download"), page.click('[data-banner="stored"] button:has-text("Download this collection")')]);
    assert.deepEqual(JSON.parse(fs.readFileSync(await download.path(), "utf8")).items, { "m-curta-1": "owned" });
    await page.click('[data-banner="stored"] button:has-text("Show the stored collection")');
    assert.deepEqual(await stats(page), { owned: "0", wish: "1", total: total.toLocaleString("en-GB") });
    await assertClean(problems);
    await context.close();
});

test("a removal after damaged data was set aside is detected: the last known collection stays shown and is copied", async () => {
    const { context, page, problems } = await open();
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    const other = await context.newPage();
    await other.goto(baseUrl);
    await other.evaluate((k) => localStorage.setItem(k, "{broken"), KEY);
    await page.waitForFunction(() => /damaged/.test((document.querySelector('[data-banner="stored"]') || {}).textContent || ""));
    await other.evaluate((k) => localStorage.removeItem(k), KEY);
    await page.waitForFunction(() => window.CALCINV.state().lock === "cleared");
    assert.equal((await stats(page)).owned, "1");
    const copies = await KEYS(page, ".cleared.");
    assert.equal(copies.length, 1);
    assert.deepEqual(JSON.parse(await raw(page, copies[0])).items, { "m-curta-1": "owned" });
    await assertClean(problems);
    await context.close();
});

test("changes made while a removed collection is shown are kept in its copy; export needs no warning then", async () => {
    const dialogs = [];
    const { context, page, problems } = await open({ dialog: (d) => { dialogs.push(d.message()); d.accept(); } });
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    const other = await context.newPage();
    await other.goto(baseUrl);
    await other.evaluate(() => localStorage.clear());
    await page.waitForSelector('[data-banner="stored"] button:has-text("Leave it empty")');
    await button(page, "m-curta-2", "wish").click();
    await settle(page);
    let copies = await KEYS(page, ".cleared.");
    assert.equal(copies.length, 1, "the same copy is updated");
    assert.deepEqual(JSON.parse(await raw(page, copies[0])).items, { "m-curta-1": "owned", "m-curta-2": "wish" });
    const backup = await exportFile(page);
    assert.deepEqual(backup.items, { "m-curta-1": "owned", "m-curta-2": "wish" });
    assert.deepEqual(dialogs, [], "no 'NOT in this backup' warning: the backup holds everything shown");
    await page.click('[data-banner="stored"] button:has-text("Leave it empty")');
    assert.match(dialogs.join(" "), /stays saved under Manage/);
    copies = await KEYS(page, ".cleared.");
    assert.deepEqual(JSON.parse(await raw(page, copies[0])).items, { "m-curta-1": "owned", "m-curta-2": "wish" });
    await assertClean(problems);
    await context.close();
});

// Low findings L1 and L4 to L7 of that review -------------------------------------------------------------------

test("L1: a change that fits here but not on top of another window's change is not saved, and says why", async () => {
    const { context, page, problems } = await open();
    const limits = await sizeLimits(page);
    await page.evaluate(buildLarge, { target: limits.state - 1200, ch: "a", key: KEY, extra: true });
    await page.reload();
    await page.waitForSelector("#list li");
    // Another window adds a 1,000-character note at the same moment (written here, so no storage event announces it).
    await page.evaluate((k) => {
        const data = JSON.parse(localStorage.getItem(k));
        data.items["m-curta-2"] = "wish"; data.details["m-curta-2"] = { t: "b".repeat(1000) };
        localStorage.setItem(k, JSON.stringify(data));
    }, KEY);
    const other = await raw(page);
    // A 1,000-character note fits the collection this window shows, but not together with the other change.
    await search(page, "curta");
    await page.click('#list button[data-edit="m-curta-1"]');
    await page.waitForSelector("#custom-dialog[open]");
    await page.fill("#d-note", "c".repeat(1000));
    await page.click("#custom-save");
    await settle(page);
    assert.match(await page.textContent('[data-banner="size"]'), /latest change was not saved: together with changes made in another window/);
    assert.equal(await raw(page), other);
    assert.ok((await raw(page)).length <= limits.state);
    assert.deepEqual(await stats(page), { owned: "1", wish: "1", total: total.toLocaleString("en-GB") });
    assert.equal(await page.evaluate(() => window.CALCINV.state().pending.length), 0);
    assert.equal(await page.evaluate(() => window.CALCINV.state().saveFailed), false);
    // A change that does not grow it is still saved.
    await page.click('#list button[data-edit="m-curta-1"]');
    await page.waitForSelector("#custom-dialog[open]");
    await page.fill("#d-note", "");
    await page.click("#custom-save");
    await settle(page);
    assert.equal(JSON.parse(await raw(page)).details["m-curta-1"], undefined);
    await assertClean(problems);
    await context.close();
});

test("L4: the copy that saving is off for cannot be deleted, and the message says why", async () => {
    const { context, page, problems } = await open({ dialog: (d) => { problems.push("dialog: " + d.message()); d.dismiss(); } });
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    const other = await context.newPage();
    await other.goto(baseUrl);
    await other.evaluate(() => localStorage.clear());
    await page.waitForSelector('[data-banner="stored"]');
    const copies = await KEYS(page, ".cleared.");
    assert.equal(copies.length, 1);
    await page.selectOption("#recovery-pick", copies[0]);
    await page.click("#recovery-delete");
    assert.match(await page.textContent('[data-banner="copies"]'), /kept while saving is off.*Restore it or Leave it empty first/);
    assert.deepEqual(await KEYS(page, ".cleared."), copies);
    assert.equal(await page.evaluate(() => window.CALCINV.state().lock), "cleared");
    await assertClean(problems);
    await context.close();
});

test("L5: another window's write in the old format keeps the pre-update lock; once the copy fits, saving goes on", async () => {
    const v3 = JSON.stringify({ schemaVersion: 3, items: { "m-curta-1": "owned" }, custom: {}, corrections: {} });
    const init = { script: (a) => {
        if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(a[0], a[1]); }
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
            if (String(key).endsWith(".pre-v4") && !window.roomy) { throw new DOMException("The quota has been exceeded.", "QuotaExceededError"); }
            return setItem.call(this, key, value);
        };
    }, arg: [KEY, v3] };
    const { context, page, problems } = await open({ init });
    await search(page, "curta");
    await button(page, "m-curta-2", "wish").click();
    await settle(page);
    assert.match(await page.textContent('[data-banner="stored"]'), /not enough room for that copy/);
    // A window of the older version writes in the old format: still no copy of it, so saving stays off.
    const v3b = JSON.stringify({ schemaVersion: 3, items: { "m-curta-1": "owned", "m-hp-1": "wish" }, custom: {}, corrections: {} });
    const other = await context.newPage();
    await other.goto(baseUrl + "?other");
    await other.evaluate((a) => localStorage.setItem(a[0], a[1]), [KEY, v3b]);
    await page.waitForFunction((t) => window.CALCINV.state().lockedRaw === t, v3b);
    assert.equal(await page.evaluate(() => window.CALCINV.state().lock), "precopy");
    assert.equal(await page.evaluate(() => window.CALCINV.state().writable), false);
    assert.match(await page.textContent('[data-banner="stored"]'), /not enough room for that copy/);
    // Room is made: the next save makes the copy, stores the change and removes the message.
    await page.evaluate(() => { window.roomy = true; });
    await button(page, "m-curta-1", "wish").click();
    await settle(page);
    assert.equal(await page.locator('[data-banner="stored"]').count(), 0);
    assert.equal(await page.evaluate(() => window.CALCINV.state().lock), null);
    assert.equal(await raw(page, KEY + ".pre-v4"), v3b);
    const data = JSON.parse(await raw(page));
    assert.equal(data.schemaVersion, 4);
    assert.deepEqual(data.items, { "m-curta-1": "wish", "m-curta-2": "wish", "m-hp-1": "wish" });
    await assertClean(problems);
    await context.close();
});

test("L6: when another window already restored the removed collection, Leave it empty and Restore it say so", async () => {
    for (const action of ["Leave it empty", "Restore it"]) {
        const { context, page, problems } = await open({ dialog: (d) => { problems.push("dialog: " + d.message()); d.dismiss(); } });
        await search(page, "curta");
        await button(page, "m-curta-1", "own").click();
        await settle(page);
        const before = await raw(page);
        const other = await context.newPage();
        await other.goto(baseUrl);
        await other.evaluate(() => localStorage.clear());
        await page.waitForSelector(`[data-banner="stored"] button:has-text("${action}")`);
        // The other window's restore, written here so that no storage event announces it first.
        await page.evaluate((a) => localStorage.setItem(a[0], a[1]), [KEY, before]);
        await page.click(`[data-banner="stored"] button:has-text("${action}")`);
        await settle(page);
        assert.match(await page.textContent('[data-banner="stored"]'), /Another window already restored this collection/, action);
        assert.equal(await page.evaluate(() => window.CALCINV.state().lock), null, action);
        assert.deepEqual(JSON.parse(await raw(page)).items, { "m-curta-1": "owned" }, action);
        assert.equal((await stats(page)).owned, "1", action);
        await assertClean(problems);
        await context.close();
    }
});

test("L7: without Web Locks, a copy made at the same moment as another window's keeps the cap and is not repeated", async () => {
    for (const twin of [false, true]) {
        const init = { script: (a) => {
            const [k, same] = a;
            Object.defineProperty(Navigator.prototype, "locks", { get() { return undefined; } });
            if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1");
                ["01", "02"].forEach((d) => localStorage.setItem(k + ".damaged.2026-01-" + d + "T00:00:00.000Z", "{old " + d));
                localStorage.setItem(k, "{broken"); }
            // Another window makes its copy just before this one writes.
            const setItem = Storage.prototype.setItem;
            let done = false;
            Storage.prototype.setItem = function (key, value) {
                if (!done && String(key).startsWith(k + ".damaged.") && !/2026-01-0[1-4]T00:00:00\.000Z$/.test(key)) {
                    done = true;
                    setItem.call(this, k + ".damaged.2026-01-04T00:00:00.000Z", same ? value : "{other");
                }
                return setItem.call(this, key, value);
            };
        }, arg: [KEY, twin] };
        const { context, page, problems } = await open({ init });
        const keys = await KEYS(page, ".damaged.");
        assert.deepEqual(keys, ["01", "02", "04"].map((d) => KEY + ".damaged.2026-01-" + d + "T00:00:00.000Z"), "twin " + twin);
        assert.equal(await raw(page), "{broken");
        assert.equal(await page.evaluate(() => window.CALCINV.state().lock), "damaged");
        assert.match(await page.textContent('[data-banner="stored"]'),
            twin ? /a copy stays saved under Manage/ : /could not be copied aside.*Already 3 copies/, "twin " + twin);
        await assertClean(problems);
        await context.close();
    }
});

test("the import's count limits hold for the collection too: marks past them are refused, and a backup past them is marked too large", async () => {
    const { context, page, problems } = await open();
    const items = {};
    for (let i = 0; i < 20000; i += 1) { items[String(100000 + i)] = "wish"; }
    await importText(page, JSON.stringify({ app: "calculator-inventory", schemaVersion: 4, items }));
    await page.waitForSelector("#import-review:not([hidden])");
    await page.click("#import-replace");
    await settle(page);
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await page.waitForSelector('[data-banner="size"]');
    assert.equal(Object.keys(JSON.parse(await raw(page)).items).length, 20000);
    // Stored data past the count limit (for example from two windows at once) still exports, marked too large.
    await page.evaluate((k) => { const d = JSON.parse(localStorage.getItem(k)); d.items["m-curta-1"] = "owned"; localStorage.setItem(k, JSON.stringify(d)); }, KEY);
    await page.reload();
    await page.waitForSelector("#list li");
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-download")]);
    assert.match(download.suggestedFilename(), /-too-large\.json$/);
    assert.equal(await page.textContent("#backup-status"), "No backup made on this device yet.");
    await assertClean(problems);
    await context.close();
});

// Import dialog, unconfirmed downloads -------------------------------------------------------------------

test("the merge dialog says that removals come back, and recommends Replace for an empty collection", async () => {
    const file = JSON.stringify({ app: "calculator-inventory", schemaVersion: 4, items: { "m-curta-1": "owned", "m-curta-2": "wish" },
        details: { "m-curta-2": { t: "a note" } } });
    // Empty collection: Replace is recommended and has the focus.
    let { context, page, problems } = await open();
    await importText(page, file);
    await page.waitForSelector("#import-review:not([hidden])");
    assert.match(await page.textContent("#import-summary li"), /empty, so choose Replace.*new device/);
    assert.doesNotMatch(await page.textContent("#import-summary"), /adds them back/);
    assert.equal(await page.evaluate(() => document.activeElement.id), "import-replace");
    await assertClean(problems);
    await context.close();
    // A collection with data, where m-curta-2 was removed since the backup: merge would bring it and its details back.
    const dialogs = [];
    ({ context, page, problems } = await open({ dialog: (d) => { dialogs.push(d.message()); d.dismiss(); } }));
    await search(page, "curta");
    await button(page, "m-curta-1", "own").click();
    await settle(page);
    await importText(page, file);
    await page.waitForSelector("#import-review:not([hidden])");
    const summary = await page.textContent("#import-summary");
    assert.doesNotMatch(summary, /choose Replace/);
    assert.match(summary, /2 entries in the file .* are not in your collection now\. A merge adds them back, including anything you removed on purpose since this backup; only Replace undoes removals\./);
    assert.equal(await page.evaluate(() => document.activeElement.id), "import-merge");
    await page.click("#import-merge");
    assert.match(dialogs.join(" "), /never removes anything: what you removed since this backup comes back/);
    assert.deepEqual(JSON.parse(await raw(page)).items, { "m-curta-1": "owned" }, "declined: nothing changed");
    await assertClean(problems);
    await context.close();
});

test("a backup through the share sheet is confirmed; a download is recorded as unconfirmed with a sooner reminder", async () => {
    const data = JSON.stringify({ schemaVersion: 4, updatedAt: "2026-12-01T10:00:00.000Z", items: { "m-curta-1": "owned" } });
    // Seed the data and stub the share sheet (a share target chosen, or the sheet cancelled).
    const init = { script: (a) => {
        if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(a[0], a[1]); }
        window.__shareResult = "ok";
        Navigator.prototype.canShare = function () { return true; };
        Navigator.prototype.share = function () {
            return window.__shareResult === "ok" ? Promise.resolve() : Promise.reject(new DOMException("cancelled", "AbortError"));
        };
    }, arg: [KEY, data] };
    let { context, page, problems } = await open({ init });
    // A cancelled share sheet is not a backup.
    await page.evaluate(() => { window.__shareResult = "cancel"; });
    await page.click("#export");
    assert.equal(await page.textContent("#backup-status"), "No backup made on this device yet.");
    await page.evaluate(() => { window.__shareResult = "ok"; });
    await page.click("#export");
    await page.waitForFunction(() => /^Last backup on this device: .* \(today\)\.$/.test(document.getElementById("backup-status").textContent));
    assert.match(await page.textContent('[data-banner="export"]'), /^Backup made/);
    assert.equal(await raw(page, "calcinv.lastdownload.v1"), null);
    // A later download is the newest backup, but unconfirmed.
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-download")]);
    assert.ok(download);
    assert.match(await page.textContent('[data-banner="export"]'), /downloaded.*cannot check that it was saved/);
    assert.match(await page.textContent("#backup-status"), /\(today\), downloaded\./);
    await assertClean(problems);
    await context.close();

    // Reminders: a download 8 days old with a change since reminds; a share 8 days old does not.
    const days = (n) => new Date(Date.now() - n * 86400000).toISOString();
    const changed = JSON.stringify({ schemaVersion: 4, updatedAt: days(1), items: { "m-curta-1": "owned" } });
    const withKeys = (keys) => ({ script: (a) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1");
        localStorage.setItem(a[0], a[1]); Object.entries(a[2]).forEach(([k, v]) => localStorage.setItem(k, v)); } }, arg: [KEY, changed, keys] });
    ({ context, page } = await open({ init: withKeys({ "calcinv.lastdownload.v1": days(8) }) }));
    assert.match(await page.textContent('[data-banner="backup"]'), /a download 8 days ago that the app cannot check/);
    await context.close();
    ({ context, page } = await open({ init: withKeys({ "calcinv.lastbackup.v1": days(8) }) }));
    assert.equal(await page.locator('[data-banner="backup"]').count(), 0);
    await context.close();
    // A share newer than a download counts as confirmed.
    ({ context, page } = await open({ init: withKeys({ "calcinv.lastdownload.v1": days(9), "calcinv.lastbackup.v1": days(8) }) }));
    assert.equal(await page.locator('[data-banner="backup"]').count(), 0);
    assert.match(await page.textContent("#backup-status"), /\(8 days ago\)\.$/);
    await context.close();
});

// External links: fixed templates, checked addresses ------------------------------------------------------

test("external links come from fixed templates: names with # ; ? % / .. & and bidi characters stay inside one encoded part", async () => {
    const { context, page, problems } = await open();
    const result = await page.evaluate(() => {
        const { Catalogue, Platform } = window.CALCINV;
        const calc = (model) => ({ model, brand: "x", market: "Brand", year: null });
        return {
            tricky: Catalogue.marketLinks(calc("A#1;2?3%4/5..6&7\u202e"), 2026).map((l) => l.url),
            slashes: Catalogue.marketLinks(calc("../.."), 2026).map((l) => l.url),
            dotsOnly: [Catalogue.pathSegment(".."), Catalogue.pathSegment("."), Catalogue.pathSegment("a..")],
            year: Catalogue.yearSearchUrl("Brand", "X&q=1#y"),
            detail: [Catalogue.detailUrl({ id: "12345" }), Catalogue.detailUrl({ id: "m-curta-1" }), Catalogue.detailUrl({ id: "1/../x" })],
            checks: ["https://www.ebay.com/x", "http://www.ebay.com/x", "https://evil.example/x", "https://www.ebay.com.evil.example/x",
                "https://user:pw@www.ebay.com/x", "https://www.ebay.com:8443/x", "javascript:alert(1)", "not a url"]
                .map((u) => Boolean(Platform.checkUrl(u))),
            externalNull: Platform.externalLink("https://evil.example/"),
            intent: Platform.intent("https://www.ebay.com/sch/i.html?_nkw=a%3Bb%20c"),
            intentRefused: Platform.intent("http://www.ebay.com/")
        };
    });
    assert.deepEqual(result.tricky, [
        "https://www.marktplaats.nl/q/Brand%20A%231%3B2%3F3%254%205..6%267%E2%80%AE%20rekenmachine/",
        "https://www.ebay.com/sch/i.html?_nkw=Brand%20A%231%3B2%3F3%254%205..6%267%E2%80%AE%20calculator"]);
    assert.deepEqual(result.slashes, [
        "https://www.marktplaats.nl/q/Brand%20..%20..%20rekenmachine/",
        "https://www.ebay.com/sch/i.html?_nkw=Brand%20..%20..%20calculator"]);
    assert.deepEqual(result.dotsOnly, [null, null, "a.."]);
    assert.equal(result.year, "https://www.google.com/search?q=Brand%20X%26q%3D1%23y%20calculator%20year%20introduced");
    assert.deepEqual(result.detail, ["https://www.calcuseum.com/SCRAPBOOK/BONUS/12345/1.htm", null, null]);
    assert.deepEqual(result.checks, [true, false, false, false, false, false, false, false]);
    assert.equal(result.externalNull, null);
    assert.equal(result.intent, "intent://www.ebay.com/sch/i.html?_nkw=a%3Bb%20c#Intent;scheme=https;action=android.intent.action.VIEW;" +
        "category=android.intent.category.BROWSABLE;S.browser_fallback_url=https%3A%2F%2Fwww.ebay.com%2Fsch%2Fi.html%3F_nkw%3Da%253Bb%2520c;end");
    assert.equal(result.intentRefused, null);
    // An added calculator with such a name gets links that stay on the marketplace hosts.
    await page.click("#add-custom");
    await addCustom(page, { brand: "Facit", model: "C1#13;?x=1&y=../.." }, "wish");
    await settle(page);
    await search(page, "facit");
    const links = await page.$$eval("#list li:first-child .links a", (as) => as.map((a) => new URL(a.href).host));
    assert.deepEqual(links, ["www.google.com", "www.marktplaats.nl", "www.ebay.com"]);
    await assertClean(problems);
    await context.close();
});

// ---------------------------------------------------------------------------
// Renamed catalogue identifiers (the catalogue's alias map)
// ---------------------------------------------------------------------------

/** Serve index.html with this alias map in its catalogue (the catalogue JSON is data, not covered by the CSP hashes). */
function withAliases(aliases) {
    const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    assert.equal(html.split('"aliases":{}').length, 2, "the catalogue has one empty alias map");
    const served = html.replace('"aliases":{}', '"aliases":' + JSON.stringify(aliases));
    overrides.set("/", served); overrides.set("/index.html", served);
    return html.match(/"catalogueVersion":"([^"]+)"/)[1].replace(/[^0-9a-z.-]/gi, "").toLowerCase().slice(0, 40);
}
const ALIASES = {
    "m-old-1": "m-curta-1", "m-old-2": "m-curta-2",
    // Ignored: the old id is still in the catalogue; the target is missing; a chain (its target is not in the catalogue); an added-calculator id.
    "08944": "m-curta-1", "m-old-3": "m-no-such-calculator", "m-old-4": "m-old-1", "u-abc123": "m-curta-1"
};

test("renamed identifiers: marks, corrections and details move on load; the old record is kept before the first save", async () => {
    const version = withAliases(ALIASES);
    try {
        const original = JSON.stringify({ schemaVersion: 4, items: { "m-old-1": "owned", "m-old-2": "wish", "m-curta-2": "owned", "08944": "wish",
            "m-old-3": "owned", "m-old-4": "wish" }, custom: {}, corrections: { "m-old-2": { y: 1950 } },
            details: { "m-old-1": { t: "moved" }, "m-old-2": { t: "old note" }, "m-curta-2": { t: "new note" } } });
        const { context, page, problems } = await open({ init: seeded(original) });
        const today = new Date().toISOString().slice(0, 10);
        assert.equal(await raw(page), original, "not rewritten just by opening");
        const banner = await page.textContent('[data-banner="aliases"]');
        assert.match(banner, /renamed 2 calculator\(s\) in your collection/);
        assert.match(banner, /For 1 of them \(m-old-2\).*the new ones are used.*kept under the old identifier/);
        const state = await page.evaluate(() => { const c = window.CALCINV.state().collection;
            return { items: Object.fromEntries(c.items), details: Object.fromEntries(c.details), corrections: Object.fromEntries(c.corrections) }; });
        assert.deepEqual(state.items, { "m-curta-1": "owned", "m-curta-2": "owned", "08944": "wish", "m-old-3": "owned", "m-old-4": "wish" },
            "owned beats wish; invalid aliases change nothing");
        assert.deepEqual(state.details, { "m-curta-1": { t: "moved" }, "m-old-2": { t: "old note" }, "m-curta-2": { t: "new note" } });
        assert.deepEqual(state.corrections, { "m-curta-2": { y: 1950 } });
        await search(page, "curta");
        await button(page, "m-curta-2", "wish").click();
        await settle(page);
        const saved = JSON.parse(await raw(page));
        assert.deepEqual(saved.items, { "m-curta-1": "owned", "m-curta-2": "wish", "08944": "wish", "m-old-3": "owned", "m-old-4": "wish" });
        assert.deepEqual(saved.details, state.details);
        assert.equal(await raw(page, KEY + ".pre-alias-" + version), original, "the record before the rename is kept");
        assert.equal(await raw(page, KEY + ".pre-alias-" + version + ".saves"), "1:" + today);
        assert.match(await page.textContent("#recovery-pick"), /Before calculators were renamed in catalogue/);
        // Reopened: nothing left to move, so no banner and no second copy.
        await page.reload();
        await page.waitForSelector("#list li");
        assert.equal(await page.locator('[data-banner="aliases"]').count(), 0);
        assert.deepEqual(await KEYS(page, ".pre-"), [KEY + ".pre-alias-" + version, KEY + ".pre-alias-" + version + ".saves"]);
        await assertClean(problems);
        await context.close();
    } finally { overrides.clear(); }
});

test("renamed identifiers: an old backup is imported under the new identifiers, and the summary says so", async () => {
    withAliases(ALIASES);
    try {
        const { context, page, problems } = await open();
        await importText(page, JSON.stringify({ app: "calculator-inventory", schemaVersion: 4, items: { "m-old-1": "owned", "m-old-2": "wish" },
            details: { "m-old-1": { t: "a note" } } }));
        await page.waitForSelector("#import-review:not([hidden])");
        assert.match(await page.textContent("#import-summary"), /older than this catalogue: This catalogue update renamed 2 calculator\(s\) in the file.*imported under the new identifiers/);
        await page.click("#import-replace");
        await settle(page);
        const saved = JSON.parse(await raw(page));
        assert.deepEqual(saved.items, { "m-curta-1": "owned", "m-curta-2": "wish" });
        assert.deepEqual(saved.details, { "m-curta-1": { t: "a note" } });
        await assertClean(problems);
        await context.close();
    } finally { overrides.clear(); }
});

test("without renamed identifiers stored data is used as it is, with no banner and no copy", async () => {
    const original = JSON.stringify({ schemaVersion: 4, items: { "m-old-1": "owned" }, custom: {}, corrections: {}, details: {} });
    const { context, page, problems } = await open({ init: seeded(original) });
    assert.equal(await page.locator('[data-banner="aliases"]').count(), 0);
    await search(page, "curta");
    await button(page, "m-curta-1", "wish").click();
    await settle(page);
    assert.deepEqual(JSON.parse(await raw(page)).items, { "m-old-1": "owned", "m-curta-1": "wish" });
    assert.deepEqual(await KEYS(page, ".pre-"), []);
    await assertClean(problems);
    await context.close();
});

// ---------------------------------------------------------------------------
// Added calculators that a later catalogue has too
// ---------------------------------------------------------------------------

const adoptIds = (page) => page.$$eval("#adopt-list li", (lis) => lis.map((li) => li.dataset.id));
const shownData = (page) => page.evaluate(() => { const c = window.CALCINV.state().collection;
    return { items: Object.fromEntries(c.items), custom: Object.fromEntries(c.custom), details: Object.fromEntries(c.details),
        corrections: Object.fromEntries(c.corrections) }; });

test("an added calculator now in the catalogue is offered; moving it carries the mark, details and a differing year; a copy is kept", async () => {
    // HP-41C is in the catalogue as HP 41C (1979, Pocket); Acme is not a catalogue brand; ZZ-999 is no catalogue model.
    const original = JSON.stringify({ schemaVersion: 4, items: { "u-hp41cmine": "owned", "u-acme41c00": "wish" },
        custom: { "u-hp41cmine": { b: "Hewlett Packard", m: "HP-41C", y: 1980, f: "pocket" }, "u-acme41c00": { b: "Acme", m: "41C" },
            "u-commzz999": { b: "Commodore", m: "ZZ-999" } },
        corrections: {}, details: { "u-hp41cmine": { c: "good", t: "from a fair" } } });
    const messages = [];
    const { context, page, problems } = await open({ init: seeded(original), dialog: (d) => { messages.push(d.message()); d.accept(); } });
    const version = await page.evaluate(() => window.CALCINV.Storage.aliasVersion);
    assert.equal(await raw(page), original, "not rewritten just by opening");
    assert.match(await page.textContent('[data-banner="adopt"]'), /^A calculator you added is now in the catalogue/);
    assert.equal(await page.isHidden("#adopt"), false);
    assert.deepEqual(await adoptIds(page), ["u-hp41cmine"]);
    assert.match(await page.textContent("#adopt-list"), /Yours: HP HP-41C \(1980, pocket\).*Catalogue: HP 41C \(1979, Pocket\)/);
    await page.click('[data-banner="adopt"] button');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.adopt), "move");
    await page.click('#adopt-list button[data-adopt="move"]');
    await settle(page);
    assert.match(messages[0], /Move your HP 41C to the catalogue's entry\? Your mark and details move there, your year is kept as your correction/);
    const saved = JSON.parse(await raw(page));
    assert.deepEqual(saved.items, { "10482": "owned", "u-acme41c00": "wish" });
    assert.deepEqual(Object.keys(saved.custom), ["u-acme41c00", "u-commzz999"]);
    assert.deepEqual(saved.details, { "10482": { c: "good", t: "from a fair" } });
    assert.deepEqual(saved.corrections, { "10482": { y: 1980 } }, "the type differs only in case, so only the year is kept");
    assert.equal(await raw(page, KEY + ".pre-adopt-" + version), original, "the record before the move is kept");
    assert.match(await page.textContent("#recovery-pick"), /Before your calculators moved to catalogue/);
    assert.equal(await page.locator('[data-banner="adopt"]').count(), 0);
    assert.equal(await page.isHidden("#adopt"), true);
    assert.match(await page.textContent("#adopt-status"), /Moved: HP 41C now carries your mark and details/);
    await search(page, "HP 41C");
    assert.match(await page.locator("#list li .meta").first().textContent(), /^1980.*corrected by you/);
    assert.deepEqual(await stats(page), { owned: "1", wish: "1", total: (total + 2).toLocaleString("en-GB") });
    await assertClean(problems);
    await context.close();
});

test("several catalogue versions, owned beats wish, both with details; declining changes nothing; Keep mine is remembered", async () => {
    const versions = await (async () => {
        const { context, page } = await open();
        const ids = await page.evaluate(() => window.CALCINV.state().baseCatalogue.calculators
            .filter((c) => c.brand === "ti" && c.model.replace(/\s*\(version-[0-9]+\)/i, "") === "1000").map((c) => c.id));
        await context.close();
        return ids;
    })();
    assert.ok(versions.length >= 2, "the catalogue has several TI 1000 versions");
    const original = JSON.stringify({ schemaVersion: 4, items: { "u-hp12cmine": "wish", "08314": "owned", "u-ti1000mine": "owned" },
        custom: { "u-hp12cmine": { b: "HP", m: "12C" }, "u-ti1000mine": { b: "Texas Instruments", m: "TI-1000" } }, corrections: {},
        details: { "u-hp12cmine": { t: "mine" }, "08314": { t: "theirs" } } });
    let decline = true;
    const messages = [];
    const { context, page, problems } = await open({ init: seeded(original), dialog: (d) => {
        messages.push(d.message());
        if (decline) { decline = false; d.dismiss(); } else { d.accept(); }
    } });
    assert.match(await page.textContent('[data-banner="adopt"]'), /^2 calculators you added are now in the catalogue/);
    assert.deepEqual(await adoptIds(page), ["u-hp12cmine", "u-ti1000mine"]);
    const hp = '#adopt-list li[data-id="u-hp12cmine"]';
    await page.click(`${hp} button[data-adopt="move"]`); // declined
    assert.equal(await raw(page), original);
    await page.click(`${hp} button[data-adopt="move"]`);
    await settle(page);
    assert.match(messages[1], /Your mark moves there.*Both have details: the catalogue entry's are kept, and yours stay in your backups under the old entry/);
    let data = await shownData(page);
    assert.equal(data.items["08314"], "owned", "owned beats wish");
    assert.equal(data.items["u-hp12cmine"], undefined);
    assert.deepEqual(data.details, { "08314": { t: "theirs" }, "u-hp12cmine": { t: "mine" } }, "nothing is dropped");
    assert.deepEqual(data.corrections, {});
    // TI 1000: a choice between the versions; Keep mine is remembered for all of them.
    const ti = '#adopt-list li[data-id="u-ti1000mine"]';
    assert.equal(await page.locator(`${ti} select option`).count(), versions.length);
    await page.click(`${ti} button[data-adopt="keep"]`);
    assert.equal(await page.locator('[data-banner="adopt"]').count(), 0);
    assert.deepEqual(JSON.parse(await raw(page, "calcinv.adopt.kept.v1")).sort(), versions.map((id) => "u-ti1000mine>" + id).sort());
    await page.reload();
    await page.waitForSelector("#list li");
    assert.equal(await page.locator('[data-banner="adopt"]').count(), 0);
    data = await shownData(page);
    assert.deepEqual(Object.keys(data.custom), ["u-ti1000mine"]);
    await assertClean(problems);
    await context.close();
});

test("moving to a chosen catalogue version; without Web Locks it settles without a warning", async () => {
    const original = JSON.stringify({ schemaVersion: 4, items: { "u-ti1000mine": "wish" },
        custom: { "u-ti1000mine": { b: "TI", m: "1000" } }, corrections: {}, details: {} });
    const init = { script: (a) => {
        Object.defineProperty(Navigator.prototype, "locks", { get() { return undefined; } });
        if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(a[0], a[1]); }
    }, arg: [KEY, original] };
    const { context, page, problems } = await open({ init });
    const ti = '#adopt-list li[data-id="u-ti1000mine"]';
    const second = await page.$eval(`${ti} select`, (s) => s.options[1].value);
    await page.selectOption(`${ti} select`, second);
    await page.click(`${ti} button[data-adopt="move"]`);
    await settle(page);
    await page.waitForFunction(() => window.CALCINV.state().unconfirmed.length === 0, null, { timeout: 10000 });
    assert.equal(await page.locator('[data-banner="save"]').count(), 0);
    const saved = JSON.parse(await raw(page));
    assert.deepEqual(saved.items, { [second]: "wish" });
    assert.deepEqual(saved.custom, {});
    await assertClean(problems);
    await context.close();
});

test("a move uses the added calculator as stored: not moved when another window renamed it; its latest year becomes the correction", async () => {
    const seed = JSON.stringify({ schemaVersion: 4, items: { "u-hp41cmine": "wish" }, custom: { "u-hp41cmine": { b: "HP", m: "HP-41C" } },
        corrections: {}, details: {} });
    // Another window renames it after this one showed the match (a write in the same document fires no storage event).
    const otherWindow = (page, entry) => page.evaluate(([k, e]) => {
        const data = JSON.parse(localStorage.getItem(k)); data.custom["u-hp41cmine"] = e; localStorage.setItem(k, JSON.stringify(data));
    }, [KEY, entry]);
    let { context, page, problems } = await open({ init: seeded(seed) });
    await otherWindow(page, { b: "HP", m: "HP-41CX" });
    await page.click('#adopt-list li[data-id="u-hp41cmine"] button[data-adopt="move"]');
    await settle(page);
    let saved = JSON.parse(await raw(page));
    assert.deepEqual(saved.custom, { "u-hp41cmine": { b: "HP", m: "HP-41CX" } }, "the renamed calculator is kept");
    assert.deepEqual(saved.items, { "u-hp41cmine": "wish" });
    assert.match(await page.textContent("#adopt-status"), /Not moved: this calculator was changed in another window/);
    await assertClean(problems);
    await context.close();

    ({ context, page, problems } = await open({ init: seeded(seed) }));
    await otherWindow(page, { b: "HP", m: "HP-41C", y: 1981, f: "Desktop" });
    await page.click('#adopt-list li[data-id="u-hp41cmine"] button[data-adopt="move"]');
    await settle(page);
    saved = JSON.parse(await raw(page));
    assert.deepEqual(saved.custom, {});
    assert.deepEqual(saved.items, { "10482": "wish" });
    assert.deepEqual(saved.corrections, { "10482": { y: 1981, f: "Desktop" } }, "the year and type as stored when the move was saved");
    await assertClean(problems);
    await context.close();
});

test("without Web Locks, marking and editing an added calculator and then moving it at once leaves nothing behind and no warning", async () => {
    const original = JSON.stringify({ schemaVersion: 4, items: { "u-hp41cmine": "wish" }, custom: { "u-hp41cmine": { b: "HP", m: "HP-41C" } },
        corrections: {}, details: { "u-hp41cmine": { c: "good" } } });
    const init = { script: (a) => {
        Object.defineProperty(Navigator.prototype, "locks", { get() { return undefined; } });
        if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(a[0], a[1]); }
    }, arg: [KEY, original] };
    const { context, page, problems } = await open({ init });
    await search(page, "HP-41C");
    // In one task, so the verification timer cannot confirm the edit before the move: both stay unconfirmed.
    const pending = await page.evaluate(() => {
        document.querySelector('#list button[data-edit="u-hp41cmine"]').click();
        document.getElementById("custom-year").value = "1981";
        const owned = document.querySelector('input[name="custom-status"][value="owned"]');
        owned.checked = true;
        owned.dispatchEvent(new Event("change"));
        document.getElementById("d-note").value = "newer note";
        document.getElementById("custom-form").requestSubmit();
        document.querySelector('#adopt-list li[data-id="u-hp41cmine"] button[data-adopt="move"]').click();
        return window.CALCINV.state().unconfirmed.map((op) => op.type + ":" + op.id);
    });
    assert.ok(pending.includes("adopt:u-hp41cmine") && pending.some((p) => p !== "adopt:u-hp41cmine" && p.endsWith(":u-hp41cmine")),
        "the edit and the move are both unconfirmed: " + pending.join(", "));
    const shown = await shownData(page);
    assert.deepEqual(shown.items, { "10482": "owned" }, "replaying the earlier mark does not bring it back under the old identifier");
    assert.deepEqual(shown.details, { "10482": { c: "good", t: "newer note" } });
    await page.waitForFunction(() => window.CALCINV.state().unconfirmed.length === 0, null, { timeout: 10000 });
    assert.equal(await page.locator('[data-banner="save"]').count(), 0);
    const saved = JSON.parse(await raw(page));
    assert.deepEqual(saved.items, { "10482": "owned" });
    assert.deepEqual(saved.custom, {});
    assert.deepEqual(saved.details, { "10482": { c: "good", t: "newer note" } });
    assert.deepEqual(saved.corrections, { "10482": { y: 1981 } });
    await assertClean(problems);
    await context.close();
});

test("without Web Locks, a move that another window overwrites with older data is made again; with them, a deleted calculator is not brought back", async () => {
    const original = { schemaVersion: 4, items: { "u-hp41cmine": "owned" }, custom: { "u-hp41cmine": { b: "HP", m: "HP-41C" } },
        corrections: {}, details: { "u-hp41cmine": { t: "mine" } } };
    // The other window still had the collection from before the move and deleted the added calculator.
    const deleted = JSON.stringify({ schemaVersion: 4, items: {}, custom: {}, corrections: {}, details: {} });
    const init = { script: (a) => {
        Object.defineProperty(Navigator.prototype, "locks", { get() { return undefined; } });
        if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(a[0], a[1]); }
    }, arg: [KEY, JSON.stringify(original)] };
    let { context, page, problems } = await open({ init });
    await page.evaluate(([k, overwrite]) => {
        document.querySelector('#adopt-list li[data-id="u-hp41cmine"] button[data-adopt="move"]').click();
        localStorage.setItem(k, overwrite); // before this window could confirm its save
    }, [KEY, deleted]);
    await page.waitForFunction(() => window.CALCINV.state().unconfirmed.length === 0, null, { timeout: 10000 });
    assert.equal(await page.locator('[data-banner="save"]').count(), 0);
    let saved = JSON.parse(await raw(page));
    assert.deepEqual(saved.items, { "10482": "owned" }, "the mark the move carried is put back");
    assert.deepEqual(saved.details, { "10482": { t: "mine" } });
    assert.deepEqual(saved.custom, {});
    await assertClean(problems);
    await context.close();

    // With Web Locks: deleted in another window before this window saved its move. Nothing comes back.
    ({ context, page, problems } = await open({ init: seeded(JSON.stringify(original)) }));
    await page.evaluate(([k, overwrite]) => localStorage.setItem(k, overwrite), [KEY, deleted]);
    await page.click('#adopt-list li[data-id="u-hp41cmine"] button[data-adopt="move"]');
    await settle(page);
    saved = JSON.parse(await raw(page));
    assert.deepEqual([saved.items, saved.details, saved.custom], [{}, {}, {}]);
    await assertClean(problems);
    await context.close();
});

test("matching keeps '+': an added HP 48G+ is offered only the catalogue's 48G+, not 48G", async () => {
    const original = JSON.stringify({ schemaVersion: 4, items: { "u-hp48gplus": "owned" },
        custom: { "u-hp48gplus": { b: "HP", m: "48G+" }, "u-hp48gplain": { b: "HP", m: "HP 48G" } }, corrections: {}, details: {} });
    const { context, page, problems } = await open({ init: seeded(original) });
    const offered = await page.evaluate(() => { const s = window.CALCINV.state();
        return window.CALCINV.Adopt.matches(s.baseCatalogue, s.collection.custom, new Set()).map((m) => [m.id, m.candidates.map((c) => c.id)]); });
    assert.deepEqual(offered, [["u-hp48gplain", ["46598"]], ["u-hp48gplus", ["314632"]]]);
    assert.equal(await page.locator('#adopt-list li[data-id="u-hp48gplus"] select').count(), 0, "one candidate: no choice");
    await assertClean(problems);
    await context.close();
});

test("without Web Locks, a move refused because another window renamed the calculator settles without a warning", async () => {
    const original = JSON.stringify({ schemaVersion: 4, items: { "u-hp41cmine": "wish" }, custom: { "u-hp41cmine": { b: "HP", m: "HP-41C" } },
        corrections: {}, details: {} });
    const init = { script: (a) => {
        Object.defineProperty(Navigator.prototype, "locks", { get() { return undefined; } });
        if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(a[0], a[1]); }
    }, arg: [KEY, original] };
    const { context, page, problems } = await open({ init });
    await page.evaluate((k) => { const d = JSON.parse(localStorage.getItem(k)); d.custom["u-hp41cmine"].m = "HP-41CX"; localStorage.setItem(k, JSON.stringify(d)); }, KEY);
    await page.click('#adopt-list li[data-id="u-hp41cmine"] button[data-adopt="move"]');
    await page.waitForFunction(() => window.CALCINV.state().unconfirmed.length === 0, null, { timeout: 10000 });
    assert.equal(await page.locator('[data-banner="save"]').count(), 0);
    assert.equal(await page.evaluate(() => window.CALCINV.state().unconfirmed.length), 0);
    assert.deepEqual(JSON.parse(await raw(page)).custom, { "u-hp41cmine": { b: "HP", m: "HP-41CX" } });
    await assertClean(problems);
    await context.close();
});

test("the result of the last move or keep stays visible and gets the focus after the panel hides", async () => {
    const original = JSON.stringify({ schemaVersion: 4, items: {}, custom: { "u-hp41cmine": { b: "HP", m: "HP-41C" }, "u-hp12cmine": { b: "HP", m: "12C" } },
        corrections: {}, details: {} });
    const { context, page, problems } = await open({ init: seeded(original) });
    await page.click('#adopt-list li[data-id="u-hp12cmine"] button[data-adopt="keep"]');
    assert.equal(await page.evaluate(() => document.activeElement.closest("li").dataset.id), "u-hp41cmine", "the next match's button");
    await page.click('#adopt-list li[data-id="u-hp41cmine"] button[data-adopt="move"]');
    await settle(page);
    assert.equal(await page.isHidden("#adopt"), true);
    assert.equal(await page.isVisible("#adopt-status"), true);
    assert.match(await page.textContent("#adopt-status"), /^Moved: HP 41C/);
    assert.equal(await page.evaluate(() => document.activeElement.id), "adopt-status");
    await assertClean(problems);
    await context.close();
});

test("without Web Locks, editing the moved calculator's note keeps checking the moved mark: an overwrite that loses it is repaired", async () => {
    const original = JSON.stringify({ schemaVersion: 4, items: { "u-hp41cmine": "owned" }, custom: { "u-hp41cmine": { b: "HP", m: "HP-41C" } },
        corrections: {}, details: { "u-hp41cmine": { t: "mine" } } });
    // Another window keeps the edited note but has neither the mark nor the added calculator.
    const overwrite = JSON.stringify({ schemaVersion: 4, items: {}, custom: {}, corrections: {}, details: { "10482": { t: "edited" } } });
    const init = { script: (a) => {
        Object.defineProperty(Navigator.prototype, "locks", { get() { return undefined; } });
        if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(a[0], a[1]); }
    }, arg: [KEY, original] };
    const { context, page, problems } = await open({ init });
    await search(page, "HP 41C");
    const ops = await page.evaluate(([k, text]) => {
        document.querySelector('#adopt-list li[data-id="u-hp41cmine"] button[data-adopt="move"]').click();
        document.querySelector('#list button[data-edit="10482"]').click();
        document.getElementById("d-note").value = "edited";
        document.getElementById("custom-form").requestSubmit();
        localStorage.setItem(k, text);
        return window.CALCINV.state().unconfirmed.map((op) => op.type + ":" + op.id);
    }, [KEY, overwrite]);
    assert.deepEqual(ops, ["adopt:u-hp41cmine", "details:10482"], "a details-only edit after the move");
    await page.waitForFunction(() => window.CALCINV.state().unconfirmed.length === 0, null, { timeout: 10000 });
    assert.equal(await page.locator('[data-banner="save"]').count(), 0);
    const saved = JSON.parse(await raw(page));
    assert.deepEqual(saved.items, { "10482": "owned" }, "the moved mark is put back");
    assert.deepEqual(saved.details, { "10482": { t: "edited" } });
    await assertClean(problems);
    await context.close();
});

test("matching keeps '€': TI €-1796 and TI 1796 are different models", async () => {
    const original = JSON.stringify({ schemaVersion: 4, items: {},
        custom: { "u-tieuro1796": { b: "TI", m: "€-1796" }, "u-tiplain1796": { b: "TI", m: "TI-1796" } }, corrections: {}, details: {} });
    const { context, page, problems } = await open({ init: seeded(original) });
    const offered = await page.evaluate(() => { const s = window.CALCINV.state();
        return window.CALCINV.Adopt.matches(s.baseCatalogue, s.collection.custom, new Set()).map((m) => [m.id, m.candidates.map((c) => c.id)]); });
    assert.deepEqual(offered, [["u-tieuro1796", ["m-ti-euro-1796"]], ["u-tiplain1796", ["43056"]]]);
    await assertClean(problems);
    await context.close();
});

const noLocks = (original) => ({ script: (a) => {
    Object.defineProperty(Navigator.prototype, "locks", { get() { return undefined; } });
    if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(a[0], a[1]); }
}, arg: [KEY, original] });

test("without Web Locks, a move of a calculator another window deleted before the save moves nothing and brings nothing back", async () => {
    const original = JSON.stringify({ schemaVersion: 4, items: { "u-hp41cmine": "owned" }, custom: { "u-hp41cmine": { b: "HP", m: "HP-41C" } },
        corrections: {}, details: { "u-hp41cmine": { t: "mine" } } });
    const deleted = JSON.stringify({ schemaVersion: 4, items: {}, custom: {}, corrections: {}, details: {} });
    const { context, page, problems } = await open({ init: noLocks(original) });
    const unconfirmed = await page.evaluate(([k, text]) => {
        localStorage.setItem(k, text); // deleted in another window; this window still offers the move
        document.querySelector('#adopt-list li[data-id="u-hp41cmine"] button[data-adopt="move"]').click();
        return window.CALCINV.state().unconfirmed.map((op) => op.type);
    }, [KEY, deleted]);
    assert.deepEqual(unconfirmed, [], "a move that moved nothing is not kept for replay");
    await page.waitForTimeout(1500); // longer than a verification round
    const saved = JSON.parse(await raw(page));
    assert.deepEqual([saved.items, saved.details, saved.custom, saved.corrections], [{}, {}, {}, {}]);
    assert.equal(await page.locator('[data-banner="save"]').count(), 0);
    await assertClean(problems);
    await context.close();
});

test("without Web Locks, an overwrite that drops the move's year correction is repaired; a later correction replaces it", async () => {
    const original = JSON.stringify({ schemaVersion: 4, items: { "u-hp41cmine": "owned" }, custom: { "u-hp41cmine": { b: "HP", m: "HP-41C", y: 1980 } },
        corrections: {}, details: {} });
    // Another window keeps the moved mark but not the correction.
    const overwrite = JSON.stringify({ schemaVersion: 4, items: { "10482": "owned" }, custom: {}, corrections: {}, details: {} });
    let { context, page, problems } = await open({ init: noLocks(original) });
    await page.evaluate(([k, text]) => {
        document.querySelector('#adopt-list li[data-id="u-hp41cmine"] button[data-adopt="move"]').click();
        localStorage.setItem(k, text);
    }, [KEY, overwrite]);
    await page.waitForFunction(() => window.CALCINV.state().unconfirmed.length === 0, null, { timeout: 10000 });
    assert.equal(await page.locator('[data-banner="save"]').count(), 0);
    let saved = JSON.parse(await raw(page));
    assert.deepEqual(saved.corrections, { "10482": { y: 1980 } }, "the correction the move made is put back");
    assert.deepEqual(saved.items, { "10482": "owned" });
    await assertClean(problems);
    await context.close();

    // Corrected again right after the move: the later correction is what must be stored, and nothing warns.
    ({ context, page, problems } = await open({ init: noLocks(original) }));
    await search(page, "HP 41C");
    await page.evaluate(() => {
        document.querySelector('#adopt-list li[data-id="u-hp41cmine"] button[data-adopt="move"]').click();
        document.querySelector('#list button[data-edit="10482"]').click();
        document.getElementById("custom-year").value = "1979"; // back to the catalogue's year: the correction goes
        document.getElementById("custom-form").requestSubmit();
    });
    await page.waitForFunction(() => window.CALCINV.state().unconfirmed.length === 0, null, { timeout: 10000 });
    assert.equal(await page.locator('[data-banner="save"]').count(), 0);
    saved = JSON.parse(await raw(page));
    assert.deepEqual(saved.corrections, {});
    await assertClean(problems);
    await context.close();
});

test("without Web Locks, notes left under the added calculator (both had notes) are put back after an overwrite drops them", async () => {
    const original = JSON.stringify({ schemaVersion: 4, items: { "u-hp41cmine": "owned" }, custom: { "u-hp41cmine": { b: "HP", m: "HP-41C" } },
        corrections: {}, details: { "u-hp41cmine": { t: "mine" }, "10482": { t: "theirs" } } });
    const overwrite = JSON.stringify({ schemaVersion: 4, items: { "10482": "owned" }, custom: {}, corrections: {}, details: { "10482": { t: "theirs" } } });
    const { context, page, problems } = await open({ init: noLocks(original) });
    await page.evaluate(([k, text]) => {
        document.querySelector('#adopt-list li[data-id="u-hp41cmine"] button[data-adopt="move"]').click();
        localStorage.setItem(k, text);
    }, [KEY, overwrite]);
    await page.waitForFunction(() => window.CALCINV.state().unconfirmed.length === 0, null, { timeout: 10000 });
    assert.equal(await page.locator('[data-banner="save"]').count(), 0);
    const saved = JSON.parse(await raw(page));
    assert.deepEqual(saved.details, { "10482": { t: "theirs" }, "u-hp41cmine": { t: "mine" } }, "nothing is dropped");
    await assertClean(problems);
    await context.close();
});

test("without Web Locks, a move records what it moved when saved: a mark removed and a note changed elsewhere first are not brought back", async () => {
    const original = JSON.stringify({ schemaVersion: 4, items: { "u-hp41cmine": "owned" }, custom: { "u-hp41cmine": { b: "HP", m: "HP-41C" } },
        corrections: {}, details: { "u-hp41cmine": { t: "old" } } });
    // Another window removed the mark and changed the note before this window saved its move ...
    const changed = JSON.stringify({ schemaVersion: 4, items: {}, custom: { "u-hp41cmine": { b: "HP", m: "HP-41C" } }, corrections: {},
        details: { "u-hp41cmine": { t: "new" } } });
    // ... and then overwrote the move with data that has none of it.
    const blank = JSON.stringify({ schemaVersion: 4, items: {}, custom: {}, corrections: {}, details: {} });
    const { context, page, problems } = await open({ init: noLocks(original) });
    await page.evaluate(([k, first, second]) => {
        localStorage.setItem(k, first);
        document.querySelector('#adopt-list li[data-id="u-hp41cmine"] button[data-adopt="move"]').click();
        localStorage.setItem(k, second);
    }, [KEY, changed, blank]);
    await page.waitForFunction(() => window.CALCINV.state().unconfirmed.length === 0, null, { timeout: 10000 });
    assert.equal(await page.locator('[data-banner="save"]').count(), 0);
    const saved = JSON.parse(await raw(page));
    assert.deepEqual(saved.items, {}, "the mark the other window removed stays removed");
    assert.deepEqual(saved.details, { "10482": { t: "new" } }, "the note as it was when the move was saved");
    await assertClean(problems);
    await context.close();
});
