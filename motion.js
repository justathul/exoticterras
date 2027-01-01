(function () {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // The tapped card photo grows into the product page photo.
  var picked = null;
  function clearPicked() {
    if (picked) picked.style.viewTransitionName = "";
    picked = null;
    var main = document.getElementById("mainimg");
    if (main) main.style.viewTransitionName = "";
  }
  document.addEventListener("click", function (e) {
    var link = e.target.closest && e.target.closest("a.rcard");
    if (!link || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var img = link.querySelector("img");
    if (!img) return;
    clearPicked();
    var main = document.getElementById("mainimg");
    if (main) main.style.viewTransitionName = "none"; // one element per name
    img.style.viewTransitionName = "pimg";
    picked = img;
  });
  addEventListener("pageshow", function (e) { if (e.persisted) clearPicked(); });

  // Cards below the fold fade in as they are scrolled to.
  if ("IntersectionObserver" in window) {
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (x) {
        if (!x.isIntersecting) return;
        x.target.classList.replace("mo-wait", "mo-in");
        seen.unobserve(x.target);
      });
    });
    document.querySelectorAll(".rcard").forEach(function (card, i) {
      if (card.getBoundingClientRect().top < innerHeight) return;
      card.classList.add("mo-wait");
      card.style.transitionDelay = (i % 2) * 60 + "ms";
      seen.observe(card);
    });
  }

  // Add to cart: the photo flies to the cart, then the cart bounces.
  function visible(el) {
    if (!el) return null;
    var r = el.getBoundingClientRect();
    return r.width && r.height && r.bottom > 0 && r.top < innerHeight ? el : null;
  }
  function cartTarget() {
    var all = document.querySelectorAll("#openCart, .sh-cart, .sh-bar");
    for (var i = 0; i < all.length; i++) if (visible(all[i])) return all[i];
    return null;
  }
  function photoFor(button) {
    for (var el = button.parentElement; el && el !== document.body; el = el.parentElement) {
      var img = el.querySelector("#mainimg, img");
      if (img && img.getBoundingClientRect().width) return img;
    }
    return null;
  }
  // capture phase: the button may be re-drawn by its own click handler
  document.addEventListener("click", function (e) {
    var button = e.target.closest && e.target.closest("button.add, button.sh-add");
    if (!button || button.disabled || !document.body.animate) return;
    var img = photoFor(button);
    if (!img) return;
    // photo scrolled off screen (phones): start from the button instead
    var from = (visible(img) || button).getBoundingClientRect(), src = img.currentSrc || img.src;
    setTimeout(function () { // after the cart bar has had a chance to appear
      var target = cartTarget();
      if (!target) return;
      var to = target.getBoundingClientRect(), ghost = document.createElement("img");
      var size = Math.max(64, Math.min(from.width, from.height, 160));
      var x = from.left + (from.width - size) / 2, y = from.top + (from.height - size) / 2;
      ghost.src = src; ghost.alt = ""; ghost.className = "mo-fly";
      ghost.style.cssText = "left:" + x + "px;top:" + y + "px;width:" + size + "px;height:" + size + "px";
      // a dialog sits above the page, so draw inside it when the button is there
      (button.closest("dialog") || document.body).appendChild(ghost);
      var dx = to.left + to.width / 2 - x - size / 2, dy = to.top + to.height / 2 - y - size / 2;
      ghost.animate([
        { transform: "none", opacity: 1 },
        { transform: "translate(" + dx + "px," + dy + "px) scale(.15)", opacity: .4 }
      ], { duration: 600, easing: "cubic-bezier(.5,0,.2,1)" }).onfinish = function () {
        ghost.remove();
        target.animate([{ scale: "1" }, { scale: "1.12" }, { scale: "1" }], { duration: 300 });
      };
    }, 30);
  }, true);
})();
