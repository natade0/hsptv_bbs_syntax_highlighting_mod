const extensionURL = (globalThis.browser ?? chrome).runtime.getURL("mod.js");
import(extensionURL).then(({ applyMod }) => applyMod(document));
