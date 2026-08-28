// ==UserScript==
// @name         Sniffies Intent Bar (iPhone)
// @namespace    http://tampermonkey.net/
// @version      1.3.3
// @description  Migration stub. Auto-updates to Intent Bar 2.x. Do not develop this file.
// @author       You
// @match        https://sniffies.com/*
// @match        https://www.sniffies.com/*
// @match        https://sniffies.com/
// @match        https://www.sniffies.com/
// @updateURL    https://gist.githubusercontent.com/CMRNCHN/30dc6137ff266308e4ffd08327dd9be3/raw/sniffies_menu_bar.user.js
// @downloadURL  https://gist.githubusercontent.com/CMRNCHN/30dc6137ff266308e4ffd08327dd9be3/raw/sniffies_menu_bar.user.js
// @run-at       document-end
// @grant        none
// ==/UserScript==

(function () {
  "use strict";

  // Intentionally does not set window.__sniffiesIntentBarIPhone so Intent Bar 2.x can load.
  if (window.__sniffiesIntentBarIPhone || window.__sniffiesIntentBar) return;

  var GIST = "https://gist.github.com/CMRNCHN/30dc6137ff266308e4ffd08327dd9be3";
  try {
    console.info(
      "Sniffies-iPhone 1.3.3 is a migration stub. Tampermonkey should replace this with Intent Bar from " + GIST
    );
  } catch (e) {}
})();
