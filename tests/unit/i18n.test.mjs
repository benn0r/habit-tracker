import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { LANGUAGES, LOCALE_CODES, LOCALES, matchLocale, negotiateLocale } from "../../lib/i18n/index.ts";
import { createTranslator } from "../../lib/i18n/translator.ts";

const markers = (text) => (text.match(/\{\w+\}|<\/?\w+>/g) || []).sort();

test("every language has every message with the same placeholders and tags", () => {
  const { messages: source } = LOCALES.en;
  for (const locale of LOCALE_CODES) {
    const { messages } = LOCALES[locale];
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(source).sort(), locale);
    for (const [key, text] of Object.entries(messages)) {
      const expected = source[key];
      if (typeof expected === "string") {
        assert.ok(text.trim(), `${locale} ${key}`);
        assert.deepEqual(markers(text), markers(expected), `${locale} ${key}`);
        continue;
      }
      // Whole numbers up to 200 reach every plural form in use.
      const rules = new Intl.PluralRules(locale);
      for (let count = 0; count <= 200; count++) {
        assert.ok(text[rules.select(count)], `${locale} ${key} ${rules.select(count)}`);
      }
      assert.deepEqual(markers(text.other), markers(expected.other), `${locale} ${key}`);
    }
  }
});

test("matches language tags and Accept-Language headers", () => {
  assert.equal(matchLocale("de-CH"), "de");
  assert.equal(matchLocale("pt-BR"), "pt-BR");
  assert.equal(matchLocale("pt"), "pt-PT");
  assert.equal(matchLocale("nn-NO"), "nb");
  assert.equal(matchLocale("sr-RS"), "sr-Latn");
  assert.equal(matchLocale("tlh"), undefined);
  assert.equal(negotiateLocale("tlh, en;q=0.5, hr-HR;q=0.9"), "hr");
  assert.equal(negotiateLocale("de;q=0, fr;q=0.1"), "fr");
  assert.equal(negotiateLocale(null), "en");
});

test("picks plural forms and formats dates per language", () => {
  const { messages } = LOCALES.hr;
  const { plural, upper } = createTranslator("hr", messages);
  assert.deepEqual(
    [1, 2, 5].map((count) => plural("unit.week", count)),
    ["tjedan", "tjedna", "tjedana"],
  );
  assert.equal(plural("points", -2, { count: "-2" }), "-2 boda");
  assert.equal(upper("nav.yourHabits"), "TVOJE NAVIKE");
  assert.match(createTranslator("de", LOCALES.de.messages).date(new Date(2026, 7, 9), { dateStyle: "long" }), /August/);
});

test("the proxy serves a landing page for every language", () => {
  const matcher = readFileSync(new URL("../../proxy.ts", import.meta.url), "utf8").match(/matcher: "\/\((.*)\)"/)[1];
  const paths = LANGUAGES.map(({ path }) => path.slice(1)).filter(Boolean);
  assert.deepEqual(matcher.split("|").sort(), paths.sort());
});
