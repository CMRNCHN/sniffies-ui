// ==UserScript==
// @name         Sniffies Intent Bar (iPhone)
// @namespace    https://github.com/CMRNCHN/sniffies-ui
// @version      1.3.4
// @description  Migration stub. Auto-updates to Intent Bar (Mobile). Do not develop this file.
// @author       You
// @match        https://sniffies.com/*
// @match        https://www.sniffies.com/*
// @match        https://sniffies.com/
// @match        https://www.sniffies.com/
// @updateURL    https://raw.githubusercontent.com/CMRNCHN/sniffies-ui/main/sniffies-intent-bar.mobile.user.js
// @downloadURL  https://raw.githubusercontent.com/CMRNCHN/sniffies-ui/main/sniffies-intent-bar.mobile.user.js
// @run-at       document-end
// @grant        none
// ==/UserScript==

(function () {
  "use strict";

  // Intentionally does not set window.__sniffiesIntentBarIPhone so Intent Bar mobile can load.
  if (window.__sniffiesIntentBarIPhone || window.__sniffiesIntentBar) return;

  var NEXT =
    "https://raw.githubusercontent.com/CMRNCHN/sniffies-ui/main/sniffies-intent-bar.mobile.user.js";
  try {
    console.info(
      "Sniffies-iPhone 1.3.4 is a migration stub. Tampermonkey should replace this with Intent Bar (Mobile) from " +
        NEXT
    );
  } catch (e) {}
})();
