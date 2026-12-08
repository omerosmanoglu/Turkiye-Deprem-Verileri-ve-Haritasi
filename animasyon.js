/* Deprem animasyonu - footer şeridi (v2: kayan panel yok).
   Ekrandaki deprem noktalarını tarih sırasına göre tek tek gösterir.
   index.html'deki #animasyonBolumu bu script tarafından doldurulur;
   üst bardaki #animasyonBaslat butonu oynat/durdur yapar.
   Gereksinim: deprem-harita.js'den (Vue mount'tan) SONRA yüklenmesi. */
(function () {
  "use strict";

  var SPEEDS = [250, 500, 800, 1200, 2000, 3000, 5000]; // ms / deprem
  var DEFAULT_SPEED = 800;
  var run = null; // { els, pos, hidden, playing, timer, last }
  var strip = null,
    observer = null,
    obsTimer = null;

  // 1) Deprem noktası (circleMarker) haritaya eklenince SVG elemanına tarih/büyüklük/lokasyon yaz
  if (window.L && L.CircleMarker && !L.__animPatched) {
    L.__animPatched = true;
    var baseOnAdd = L.CircleMarker.prototype.onAdd;
    L.CircleMarker.prototype.onAdd = function (map) {
      var r = baseOnAdd.call(this, map),
        e = this._eq;
      if (e && this._path) {
        this._path.setAttribute("data-z", e.zaman);
        this._path.setAttribute("data-m", e.buyukluk == null ? "" : e.buyukluk);
        this._path.setAttribute("data-l", e.lokasyon || "");
      }
      return r;
    };
  }

  // 2) Ekranda görünen deprem noktaları, eskiden yeniye
  function collect() {
    var mapEl = document.getElementById("map");
    if (!mapEl) {
      return [];
    }
    var box = mapEl.getBoundingClientRect(),
      list = [].slice.call(mapEl.querySelectorAll(".leaflet-overlay-pane path[data-z]"));
    return list
      .filter(function (el) {
        var r = el.getBoundingClientRect();
        return r.width > 0 && r.right > box.left && r.left < box.right && r.bottom > box.top && r.top < box.bottom;
      })
      .sort(function (a, b) {
        var x = a.getAttribute("data-z"),
          y = b.getAttribute("data-z");
        return x < y ? -1 : x > y ? 1 : 0;
      });
  }

  function toast(msg) {
    var t = document.createElement("div");
    t.className = "anim-toast";
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () {
      t.remove();
    }, 4000);
  }

  function q(sel) {
    return strip.querySelector(sel);
  }
  function speed() {
    return parseInt(q(".anim-speed").value, 10) || 0; // 0 = manuel
  }

  // ISO "2023-02-06T03:01:33" -> "06.02.2023 03:01"
  function fmtDate(z) {
    if (!z || z.length < 16) {
      return z || "-";
    }
    var p = z.substring(0, 16).split(/[-T:]/); // y, m, d, H, Mi
    return p[2] + "." + p[1] + "." + p[0] + " " + p[3] + ":" + p[4];
  }

  // 3) Şerit: index.html'deki #animasyonBolumu'nu doldur (footer'da, sayfa açılırken)
  function buildStrip() {
    strip = document.getElementById("animasyonBolumu");
    if (!strip || strip.childElementCount) {
      return;
    }
    strip.innerHTML =
      '<div class="anim-left tip" data-tip="Ekrandaki depremler eskiden yeniye oynatılır">' +
      '<i class="bi bi-calendar-event"></i><span class="anim-date">-</span>' +
      '<i class="bi bi-geo-fill"></i><span class="anim-loc">Önce haritada bir noktaya tıklayın</span>' +
      "</div>" +
      '<div class="anim-center">' +
      '<span class="anim-count">0 / 0</span>' +
      '<input type="range" class="form-range anim-range tip" min="0" max="0" value="0" data-tip="İlerleme · adıma atla">' +
      "</div>" +
      '<div class="anim-right">' +
      '<button type="button" class="anim-btn anim-play tip" data-tip="Başlat (otomatik oynat)" aria-label="Başlat"><i class="bi bi-play-fill"></i></button>' +
      '<button type="button" class="anim-btn anim-back tip" data-tip="Bir deprem geri" aria-label="Geri"><i class="bi bi-skip-backward-fill"></i></button>' +
      '<button type="button" class="anim-btn anim-next tip" data-tip="Bir deprem ileri" aria-label="İleri"><i class="bi bi-skip-forward-fill"></i></button>' +
      '<button type="button" class="anim-btn anim-pause tip" data-tip="Durdur" aria-label="Durdur"><i class="bi bi-stop-fill"></i></button>' +
      '<button type="button" class="anim-btn anim-clear tip" data-tip="Sıfırla: tüm depremleri göster" aria-label="Sıfırla"><i class="bi bi-eraser-fill"></i></button>' +
      '<select class="anim-speed tip" data-tip="Hız (sn/deprem) · Manuel: İleri/Geri ile">' +
      '<option value="0">Manuel</option>' +
      SPEEDS.map(function (s) {
        return '<option value="' + s + '"' + (s === DEFAULT_SPEED ? " selected" : "") + ">" + (s / 1000).toLocaleString("tr-TR") + " sn</option>";
      }).join("") +
      "</select>" +
      "</div>";

    q(".anim-play").addEventListener("click", play);
    q(".anim-back").addEventListener("click", back);
    q(".anim-next").addEventListener("click", next);
    q(".anim-pause").addEventListener("click", pause);
    q(".anim-clear").addEventListener("click", clearAll);
    q(".anim-range").addEventListener("input", function () {
      var k = parseInt(this.value, 10) || 0; // pause() kaydırıcıyı sıfırladığı için önce oku
      if (ensure()) {
        pause();
        hideAll();
        setPos(k, false);
      }
    });
    q(".anim-speed").addEventListener("change", function () {
      // Hız seçimi, oynarken anında uygulanır
      if (run && run.playing) {
        clearTimeout(run.timer);
        if (speed()) {
          run.timer = setTimeout(tick, speed());
        } else {
          pause();
        }
      }
    });
  }

  // Üst bardaki buton oynatma durumunu yansıtır
  function setToolbar(playing) {
    var b = document.getElementById("animasyonBaslat");
    if (b) {
      b.classList.toggle("btn-light", !playing);
      b.classList.toggle("btn-warning", playing);
      b.title = playing ? "Animasyonu durdur" : "Animasyonu başlat";
      var i = b.querySelector("i");
      if (i) {
        i.className = playing ? "bi bi-pause-circle-fill" : "bi bi-play-circle-fill";
      }
    }
  }

  // 4) Durum
  function prepare() {
    if (run) {
      clearTimeout(run.timer);
    }
    run = { els: collect(), pos: 0, hidden: false, playing: false, timer: null, last: null };
    updateUi();
  }

  // Yeni arama yapıldıysa (noktalar yenilendiyse/ilk kez geldiyse) listeyi yeniden topla
  function ensure() {
    if (!run || !run.els.length || !run.els[0].isConnected) {
      prepare();
    }
    if (!run.els.length) {
      toast("Ekranda deprem noktası yok. Önce haritada bir noktaya tıklayıp depremleri getirin.");
      return false;
    }
    return true;
  }

  function hideEl(el) {
    el.style.display = "none";
    el.classList.remove("anim-pop", "anim-last");
  }
  function showEl(el, pop) {
    el.style.display = "";
    el.classList.remove("anim-pop");
    if (pop) {
      el.classList.add("anim-pop");
    }
  }
  function hideAll() {
    if (!run.hidden) {
      run.els.forEach(hideEl);
      run.hidden = true;
      run.pos = 0;
      run.last = null;
    }
  }

  // pos = şu an görünen deprem sayısı (0..n)
  function setPos(k, pop) {
    var r = run,
      n = r.els.length,
      i;
    k = Math.max(0, Math.min(n, k));
    if (k === r.pos + 1) {
      showEl(r.els[k - 1], pop);
    } else if (k === r.pos - 1) {
      hideEl(r.els[k]);
    } else if (k !== r.pos) {
      for (i = 0; i < n; i++) {
        if (i < k) {
          showEl(r.els[i], false);
        } else {
          hideEl(r.els[i]);
        }
      }
    }
    r.pos = k;
    if (r.last) {
      r.last.classList.remove("anim-last");
    }
    r.last = k > 0 ? r.els[k - 1] : null;
    if (r.last) {
      r.last.classList.add("anim-last");
    }
    updateUi();
  }

  function updateUi() {
    if (!strip) {
      return;
    }
    var r = run || { els: [], pos: 0, playing: false },
      n = r.els.length,
      el = r.pos > 0 ? r.els[r.pos - 1] : null,
      z = el ? el.getAttribute("data-z") || "" : "",
      m = el ? el.getAttribute("data-m") : "",
      info;
    if (el) {
      info = (m ? "M" + Number(m).toFixed(1) + " · " : "") + (el.getAttribute("data-l") || "");
    } else if (n) {
      info = n + " deprem hazır · İleri ile adım, Başlat ile oynat";
    } else {
      info = "Ekranda deprem noktası yok";
    }
    if (!el && n && document.querySelector("#map .marker-cluster")) {
      info += " (kümeleme açık: yalnızca tek görünen noktalar oynar)";
    }
    q(".anim-date").textContent = el ? fmtDate(z) : "-";
    q(".anim-loc").textContent = info;
    q(".anim-left").setAttribute("data-tip", el ? fmtDate(z) + " · " + info : info);
    q(".anim-count").textContent = r.pos + " / " + n;
    q(".anim-range").max = n;
    q(".anim-range").value = r.pos;
    q(".anim-range").disabled = !n;
    q(".anim-back").disabled = r.pos <= 0;
    q(".anim-next").disabled = r.pos >= n;
    q(".anim-pause").disabled = !r.playing;
    q(".anim-play").disabled = !!r.playing;
    setToolbar(!!r.playing);
  }

  // 5) Komutlar
  function play() {
    if (!ensure()) {
      return;
    }
    if (!speed()) {
      toast("Manuel modda: İleri / Geri ile ilerleyin. Otomatik oynatma için bir hız seçin.");
      return;
    }
    pause();
    hideAll();
    if (run.pos >= run.els.length) {
      setPos(0, false); // bittiyse baştan
    }
    run.playing = true;
    updateUi();
    tick();
  }

  function tick() {
    var r = run;
    if (!r || !r.playing) {
      return;
    }
    if (!r.els[0].isConnected) {
      prepare(); // yeni arama yapıldı
      return;
    }
    setPos(r.pos + 1, true);
    if (r.pos >= r.els.length) {
      r.playing = false;
      updateUi();
    } else {
      r.timer = setTimeout(tick, speed() || 800);
    }
  }

  function pause() {
    if (run) {
      clearTimeout(run.timer);
      run.playing = false;
      updateUi();
    }
  }
  function next() {
    if (ensure()) {
      pause();
      hideAll();
      setPos(run.pos + 1, true);
    }
  }
  function back() {
    if (ensure()) {
      pause();
      hideAll();
      setPos(run.pos - 1, false);
    }
  }

  // Temizle: her şeyi eski haline (hepsi görünür) getir, ekrandaki noktaları yeniden topla
  function clearAll() {
    if (run) {
      clearTimeout(run.timer);
      run.els.forEach(function (el) {
        showEl(el, false);
        el.classList.remove("anim-last");
      });
    }
    prepare();
  }

  // Yeni arama sonrası noktalar yenilenir; liste otomatik yeniden toplanır
  function watchMap() {
    var pane = document.querySelector("#map .leaflet-overlay-pane");
    if (observer || !pane || !window.MutationObserver) {
      return;
    }
    observer = new MutationObserver(function () {
      clearTimeout(obsTimer);
      obsTimer = setTimeout(function () {
        if (run && (!run.els.length || !run.els[0].isConnected)) {
          prepare(); // ilk arama / yeni arama sonrası liste ve sayaç güncellensin
        }
      }, 200);
    });
    observer.observe(pane, { childList: true, subtree: true });
  }

  // Üst bardaki buton: oynat / durdur
  document.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest("#animasyonBaslat")) {
      if (run && run.playing) {
        pause();
      } else {
        play();
      }
    }
  });

  buildStrip();
  watchMap();
  prepare();
})();
