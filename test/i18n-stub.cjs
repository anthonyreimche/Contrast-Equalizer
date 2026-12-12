// A stand-in for api.i18n: looks each key up in `messages` (the English when
// it isn't there), fills `{name}` placeholders as core does, and records every
// key asked for in `asked`.
module.exports = function i18nStub(messages = {}, asked = new Set()) {
  const t = (key, values) => {
    asked.add(key);
    const text = key in messages ? messages[key] : key;
    return text.replace(/\{(\w+)\}/g, (token, name) => (values && values[name] !== undefined ? String(values[name]) : token));
  };
  return { t, useT: () => t, language: () => "en", useLanguage: () => "en", onChange: () => () => undefined };
};
