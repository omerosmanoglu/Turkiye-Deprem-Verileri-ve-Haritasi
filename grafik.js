(function () {
  "use strict";

  var API = "DepremData.ashx";
  var modalEl = document.getElementById("grafikModal");
  var btnEl = document.getElementById("grafikBtn");
  if (!modalEl || !btnEl) return;

  var bsModal = null;
  var charts = {};
  var abortCtl = null;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function fmt(v, d) {
    if (v === null || v === undefined || v === "") return "-";
    var n = Number(v);
    return isNaN(n) ? "-" : n.toFixed(d);
  }

  function magColor(m) {
    if (m === null || m === undefined) return "#6c757d";
    if (m < 2) return "#9e9e9e";
    if (m < 3) return "#43a047";
    if (m < 4) return "#fdd835";
    if (m < 5) return "#fb8c00";
    if (m < 6) return "#e53935";
    return "#7f0000";
  }

  function getAppProxy() {
    var el = document.getElementById("app");
    if (el && el._vnode && el._vnode.component && el._vnode.component.proxy) {
      return el._vnode.component.proxy;
    }
    return null;
  }

  function normLng(l) {
    return ((((l + 180) % 360) + 360) % 360) - 180;
  }

  function buildQs(c, s) {
    var p = [];
    function add(k, v) {
      if (v !== "" && v !== null && v !== undefined) {
        p.push(k + "=" + encodeURIComponent(v));
      }
    }
    add("lat", c.lat.toFixed(6));
    add("lng", normLng(c.lng).toFixed(6));
    add("radiusKm", s.radiusKm);
    add("startDate", s.startDate);
    add("endDate", s.endDate);
    add("minMagnitude", s.minMag);
    add("maxMagnitude", s.maxMag);
    add("minDepth", s.minDepth);
    add("maxDepth", s.maxDepth);
    add("limit", s.limit);
    return p.join("&");
  }

  function getChart(id) {
    var el = document.getElementById(id);
    if (!el) return null;
    if (charts[id]) {
      charts[id].dispose();
    }
    charts[id] = echarts.init(el);
    return charts[id];
  }

  function resizeAll() {
    Object.keys(charts).forEach(function (k) {
      if (charts[k]) charts[k].resize();
    });
  }

  function setState(loading, error, showGrid) {
    document.getElementById("grafikLoading").style.display = loading ? "" : "none";
    var errEl = document.getElementById("grafikError");
    errEl.style.display = error ? "" : "none";
    errEl.textContent = error || "";
    document.getElementById("grafikGrid").style.display = showGrid ? "" : "none";
  }

  function renderYillik(list) {
    var c = getChart("chartYillik");
    if (!c) return;
    list = list || [];
    c.setOption({
      tooltip: {
        trigger: "axis",
        confine: true,
        extraCssText: "z-index:99999;",
        formatter: function (params) {
          var idx = params[0] ? params[0].dataIndex : -1;
          var r = list[idx];
          if (!r) return "";
          return (
            "<b>" + esc(r.yilEtiket) + "</b><br/>" +
            "Deprem Sayısı: <b>" + (r.depremSayisi != null ? r.depremSayisi : "-") + "</b>" +
            (r.degisimYuzde != null ? " (" + (r.degisimYuzde > 0 ? "+" : "") + r.degisimYuzde + "%)" : "") + "<br/>" +
            "Büyüklük (Ort / Max): <b>" + fmt(r.buyuklukOrt, 2) + " / " + fmt(r.buyuklukMax, 2) + "</b><br/>" +
            "M&gt;=4 Sayısı: <b>" + (r.m4Ustu != null ? r.m4Ustu : 0) + "</b><br/>" +
            "Derinlik (Ort): <b>" + fmt(r.derinlikOrt, 1) + " km</b><br/>" +
            "Mesafe (Ort): <b>" + fmt(r.mesafeOrt, 1) + " km</b><br/>" +
            "Konum Hissedilen: <b>" + fmt(r.konumHissedilen, 1) + "</b><br/>" +
            "Şiddet: " + esc(r.hissedilenSiddet || "-") + "<br/>" +
            "Tahmini Etki: " + esc(r.tahminiEtki || "-")
          );
        }
      },
      legend: { data: ["Deprem Sayısı", "Max Büyüklük", "Konum Hissedilen"], bottom: 0 },
      grid: { left: 50, right: 50, top: 24, bottom: 52 },
      dataZoom: [{ type: "inside" }, { type: "slider", height: 18, bottom: 26 }],
      xAxis: { type: "category", data: list.map(function (x) { return x.yilEtiket; }), boundaryGap: false },
      yAxis: [
        { type: "value", name: "Adet", minInterval: 1 },
        { type: "value", name: "M", min: 0 }
      ],
      series: [
        {
          name: "Deprem Sayısı",
          type: "line",
          smooth: true,
          areaStyle: { opacity: 0.15 },
          data: list.map(function (x) { return x.depremSayisi; })
        },
        {
          name: "Max Büyüklük",
          type: "line",
          yAxisIndex: 1,
          smooth: true,
          data: list.map(function (x) { return x.buyuklukMax; })
        },
        {
          name: "Konum Hissedilen",
          type: "line",
          yAxisIndex: 1,
          smooth: true,
          lineStyle: { type: "dashed" },
          data: list.map(function (x) { return x.konumHissedilen; })
        }
      ]
    });
  }

  function renderBuyukluk(list) {
    var c = getChart("chartBuyukluk");
    if (!c) return;
    list = list || [];
    c.setOption({
      tooltip: {
        trigger: "item",
        confine: true,
        extraCssText: "z-index:99999;",
        formatter: function (params) {
          var r = params.data.raw;
          if (!r) return "";
          return (
            "<b>M " + esc(r.aralik) + "</b><br/>" +
            "Deprem Sayısı: <b>" + r.depremSayisi + "</b> (%" + fmt(r.yuzde, 2) + ")<br/>" +
            "Şiddet: <b>" + esc(r.siddet) + "</b><br/>" +
            esc(r.etki)
          );
        }
      },
      legend: { bottom: 0, type: "scroll" },
      series: [{
        name: "Büyüklük Dağılımı",
        type: "pie",
        radius: ["36%", "66%"],
        center: ["50%", "44%"],
        avoidLabelOverlap: true,
        itemStyle: { borderRadius: 4, borderColor: "#fff", borderWidth: 1.5 },
        label: { show: true, formatter: "{b}\n%{d}" },
        data: list.map(function (x) {
          var m = x.sira === 1 ? 1.5 : x.sira === 2 ? 2.5 : x.sira === 3 ? 3.5 : x.sira === 4 ? 4.5 : x.sira === 5 ? 5.5 : x.sira === 6 ? 6.5 : null;
          return {
            name: "M " + x.aralik,
            value: x.depremSayisi,
            itemStyle: { color: magColor(m) },
            raw: x
          };
        })
      }]
    });
  }

  function renderAylik(list) {
    var c = getChart("chartAylik");
    if (!c) return;
    list = list || [];
    c.setOption({
      tooltip: {
        trigger: "axis",
        confine: true,
        extraCssText: "z-index:99999;",
        formatter: function (params) {
          var r = list[params[0].dataIndex];
          if (!r) return "";
          return (
            "<b>" + esc(r.ay) + "</b><br/>" +
            "Deprem Sayısı: <b>" + r.depremSayisi + "</b> (%" + fmt(r.yuzde, 2) + ")<br/>" +
            "Büyüklük (Ort / Max): <b>" + fmt(r.buyuklukOrt, 2) + " / " + fmt(r.buyuklukMax, 2) + "</b>"
          );
        }
      },
      grid: { left: 50, right: 45, top: 24, bottom: 36 },
      xAxis: { type: "category", data: list.map(function (x) { return x.ay; }) },
      yAxis: [
        { type: "value", name: "Adet", minInterval: 1 },
        { type: "value", name: "Ort M", min: 0 }
      ],
      series: [
        {
          name: "Deprem Sayısı",
          type: "bar",
          data: list.map(function (x) { return x.depremSayisi; }),
          itemStyle: { color: "#0d6efd" }
        },
        {
          name: "Ort Büyüklük",
          type: "line",
          yAxisIndex: 1,
          smooth: true,
          data: list.map(function (x) { return x.buyuklukOrt; }),
          itemStyle: { color: "#fd7e14" }
        }
      ]
    });
  }

  function renderZaman(list) {
    var c = getChart("chartZaman");
    if (!c) return;
    list = list || [];
    c.setOption({
      tooltip: {
        trigger: "item",
        confine: true,
        extraCssText: "z-index:99999;",
        formatter: function (p) {
          var r = p.data.raw;
          return (
            "<b>M " + fmt(r.buyukluk, 2) + "</b> · " + esc(r.tarih) + "<br/>" +
            esc(r.lokasyon || "-") + "<br/>" +
            "Derinlik: <b>" + fmt(r.derinlik, 1) + " km</b> · Mesafe: <b>" + fmt(r.mesafe, 1) + " km</b><br/>" +
            "Konum Hissedilen: <b>" + fmt(r.hissedilen, 1) + "</b>"
          );
        }
      },
      grid: { left: 52, right: 24, top: 24, bottom: 48 },
      dataZoom: [{ type: "inside", xAxisIndex: 0 }, { type: "slider", xAxisIndex: 0, height: 18, bottom: 10 }],
      xAxis: {
        type: "value",
        name: "Yıl",
        scale: true,
        axisLabel: {
          formatter: function (v) { return v < 0 ? "M.Ö." + Math.abs(Math.round(v)) : String(Math.round(v)); }
        }
      },
      yAxis: { type: "value", name: "Büyüklük (M)", scale: true },
      series: [{
        type: "scatter",
        symbolSize: function (val, params) {
          var m = params.data.raw.buyukluk;
          return Math.max(5, Math.min(24, (m || 1) * 3.2));
        },
        data: list.map(function (r) {
          return {
            value: [r.ondalikYil, r.buyukluk],
            itemStyle: { color: magColor(r.buyukluk), opacity: 0.78 },
            raw: r
          };
        })
      }]
    });
  }

  function renderMesafe(list) {
    var c = getChart("chartMesafe");
    if (!c) return;
    list = list || [];
    c.setOption({
      tooltip: {
        trigger: "axis",
        confine: true,
        extraCssText: "z-index:99999;",
        formatter: function (params) {
          var r = list[params[0].dataIndex];
          if (!r) return "";
          return (
            "<b>" + esc(r.aralik) + "</b><br/>" +
            "Deprem Sayısı: <b>" + r.depremSayisi + "</b><br/>" +
            "En Küçük (Min): <b>" + fmt(r.buyuklukMin, 2) + "</b><br/>" +
            "Ortalama (Ort): <b>" + fmt(r.buyuklukOrt, 2) + "</b><br/>" +
            "En Büyük (Max): <b>" + fmt(r.buyuklukMax, 2) + "</b><br/>" +
            "Hissedilen (Max): <b>" + fmt(r.hissedilenMax, 1) + "</b>"
          );
        }
      },
      legend: { data: ["En Küçük", "Ortalama", "En Büyük"], bottom: 0 },
      grid: { left: 48, right: 20, top: 24, bottom: 48 },
      xAxis: { type: "category", data: list.map(function (x) { return x.aralik; }) },
      yAxis: { type: "value", name: "Büyüklük (M)", min: 0 },
      series: [
        { name: "En Küçük", type: "bar", data: list.map(function (x) { return x.buyuklukMin; }), itemStyle: { color: "#43a047" } },
        { name: "Ortalama", type: "bar", data: list.map(function (x) { return x.buyuklukOrt; }), itemStyle: { color: "#fb8c00" } },
        { name: "En Büyük", type: "bar", data: list.map(function (x) { return x.buyuklukMax; }), itemStyle: { color: "#e53935" } }
      ]
    });
  }

  function renderSaatlik(list) {
    var c = getChart("chartSaatlik");
    if (!c) return;
    list = list || [];
    var gece = 0, gunduz = 0;
    list.forEach(function (x) {
      if (x.donem === "Gece") gece += x.depremSayisi || 0;
      else gunduz += x.depremSayisi || 0;
    });
    var toplam = gece + gunduz;
    var subText = toplam > 0
      ? "Gece (18-06): %" + ((gece * 100) / toplam).toFixed(1) + " · Gündüz (06-18): %" + ((gunduz * 100) / toplam).toFixed(1)
      : "";
    c.setOption({
      title: { text: subText, left: "center", top: 0, textStyle: { fontSize: 12, fontWeight: "normal", color: "#555" } },
      tooltip: {
        trigger: "axis",
        confine: true,
        extraCssText: "z-index:99999;",
        formatter: function (params) {
          var r = list[params[0].dataIndex];
          if (!r) return "";
          return (
            "<b>" + esc(r.saatEtiket) + " (" + esc(r.donem) + ")</b><br/>" +
            "Deprem Sayısı: <b>" + r.depremSayisi + "</b><br/>" +
            "Büyüklük (Ort / Max): <b>" + fmt(r.buyuklukOrt, 2) + " / " + fmt(r.buyuklukMax, 2) + "</b>"
          );
        }
      },
      grid: { left: 48, right: 20, top: 32, bottom: 36 },
      xAxis: { type: "category", data: list.map(function (x) { return x.saatEtiket; }) },
      yAxis: { type: "value", name: "Adet", minInterval: 1 },
      series: [{
        type: "bar",
        data: list.map(function (x) {
          return {
            value: x.depremSayisi,
            itemStyle: { color: x.donem === "Gece" ? "#2c3e50" : "#f39c12" }
          };
        })
      }]
    });
  }

  function openGrafik() {
    var vm = getAppProxy();
    if (!vm || !vm.center) return;

    if (!bsModal) bsModal = new bootstrap.Modal(modalEl);
    var sub = document.getElementById("grafikSubtitle");
    if (sub) {
      sub.textContent = "(" + fmt(vm.center.lat, 4) + ", " + fmt(vm.center.lng, 4) + " · " + vm.settings.radiusKm + " km)";
    }

    setState(true, "", false);
    bsModal.show();

    if (abortCtl) abortCtl.abort();
    abortCtl = new AbortController();

    fetch(API + "?action=grafik&" + buildQs(vm.center, vm.settings), {
      signal: abortCtl.signal,
      cache: "no-store"
    })
      .then(function (r) {
        return r.json().catch(function () {
          throw new Error("Sunucudan geçersiz yanıt alındı.");
        });
      })
      .then(function (j) {
        if (!j.success) throw new Error(j.message || "Grafik verisi alınamadı.");
        var d = j.data;
        if (!d || d.ok === false) {
          throw new Error((d && d.mesaj) || "Bu aralıkta deprem kaydı yok.");
        }
        setState(false, "", true);
        setTimeout(function () {
          renderYillik(d.yillik);
          renderBuyukluk(d.buyuklukDagilimi);
          renderAylik(d.aylikYogunluk);
          renderZaman(d.zamanCizelgesi);
          renderMesafe(d.mesafeAnalizi);
          renderSaatlik(d.saatlikDagilim);
          resizeAll();
        }, 50);
      })
      .catch(function (e) {
        if (e && e.name === "AbortError") return;
        setState(false, e.message || "Grafik alınamadı.", false);
      });
  }

  btnEl.addEventListener("click", openGrafik);
  modalEl.addEventListener("shown.bs.modal", resizeAll);
  window.addEventListener("resize", resizeAll);
})();
