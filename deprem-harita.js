(function () {
  "use strict";

  var API = "DepremData.ashx";
  var FAY_URL = "fayHarita.xml"; // index.html ile aynı klasörde
  var STORE_KEY = "depremHarita.settings.v1";
  var DEFAULTS = {
    radiusKm: 150,
    startDate: "",
    endDate: "",
    minMag: "",
    maxMag: "",
    minDepth: "",
    maxDepth: "",
    showPoints: true,
    cluster: true,
    heat: false,
    colorByMag: true,
    limit: 1500,
    initLat: 39.0,
    initLng: 35.0,
    initZoom: 6,
    baseMap: "osm",
  };

  var ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/";

  var A_OSM = "&copy; OpenStreetMap katkıda bulunanlar";
  var A_ESRI = "Tiles &copy; Esri";

  var BASEMAPS = [
    // 1. Standart OpenStreetMap
    {
      id: "osm",
      name: "Standart (OSM)",
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      attr: A_OSM,
      max: 19,
    },

    // 2. Minimal Gri OpenStreetMap
    {
      id: "osm-gray",
      name: "Minimal Gri (OSM)",
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      attr: A_OSM,
      max: 19,
      className: "basemap-gray",
    },

    // 3. Uydu
    {
      id: "sat",
      name: "Uydu",
      url: ESRI + "World_Imagery/MapServer/tile/{z}/{y}/{x}",
      attr: A_ESRI,
      max: 19,
    },

    // 4. Uydu + İsimler
    {
      id: "sat1",
      name: "Uydu + İsimler",
      url: ESRI + "World_Imagery/MapServer/tile/{z}/{y}/{x}",
      attr: A_ESRI,
      max: 19,
      labels: ESRI + "Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
    },

    // 5. Esri Topografik
    {
      id: "esri-topo",
      name: "Esri Topografik",
      url: ESRI + "World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
      attr: A_ESRI,
      max: 19,
    },

    // 6. Esri Sokak Haritası
    {
      id: "esri-street",
      name: "Esri Sokak Haritası",
      url: ESRI + "World_Street_Map/MapServer/tile/{z}/{y}/{x}",
      attr: A_ESRI,
      max: 19,
    },

    // 7. Esri Fiziki Harita
    {
      id: "esri-physical",
      name: "Esri Fiziki Harita",
      url: ESRI + "World_Physical_Map/MapServer/tile/{z}/{y}/{x}",
      attr: A_ESRI,
      max: 8,
    },

    // 8. Esri Gölgelendirilmiş Arazi
    {
      id: "esri-shaded",
      name: "Esri Arazi Rölyefi",
      url: ESRI + "World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}",
      attr: A_ESRI,
      max: 13,
    },

    // 9. OpenTopoMap
    {
      id: "topo",
      name: "OpenTopoMap",
      url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
      attr: A_OSM + ", SRTM, &copy; OpenTopoMap",
      max: 17,
      sub: "abc",
    },
  ];

  var LEGEND = [
    ["#9e9e9e", "0.0 - 1.9"],
    ["#43a047", "2.0 - 2.9"],
    ["#fdd835", "3.0 - 3.9"],
    ["#fb8c00", "4.0 - 4.9"],
    ["#e53935", "5.0 - 5.9"],
    ["#7f0000", "6.0+"],
  ];

  // Leaflet nesneleri Vue reaktifliği dışında tutulur
  var map, circle, centerMarker, dataLayer, heatLayer, modal, importModal, reportModal, faultLayer, reportCtl, baseLayer;
  var abortCtl = null,
    seq = 0,
    lastQs = "";

  function copy(o) {
    return JSON.parse(JSON.stringify(o));
  }
  function loadSettings() {
    var s = copy(DEFAULTS);
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        for (var k in s) {
          if (o.hasOwnProperty(k)) {
            s[k] = o[k];
          }
        }
      }
    } catch (e) {
      /* yok say */
    }
    return s;
  }
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmt(v, d) {
    return v === null || v === undefined || v === "" ? "-" : Number(v).toFixed(d);
  }
  function normLng(l) {
    return ((((l + 180) % 360) + 360) % 360) - 180;
  }
  function magColor(m) {
    if (m === null || m === undefined) {
      return "#6c757d";
    }
    if (m < 2) {
      return "#9e9e9e";
    }
    if (m < 3) {
      return "#43a047";
    }
    if (m < 4) {
      return "#fdd835";
    }
    if (m < 5) {
      return "#fb8c00";
    }
    if (m < 6) {
      return "#e53935";
    }
    return "#7f0000";
  }
  function magRadius(m) {
    return m === null || m === undefined ? 4 : Math.min(18, Math.max(4, 2 + m * 1.9));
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
  function getJson(action, qs, signal) {
    return fetch(API + "?action=" + action + "&" + qs, { signal: signal, cache: "no-store" })
      .then(function (r) {
        return r.json().catch(function () {
          throw new Error("Sunucudan geçersiz yanıt alındı.");
        });
      })
      .then(function (j) {
        if (!j.success) {
          throw new Error(j.message || "İstek başarısız.");
        }
        return j;
      });
  }
  function popupHtml(e, color) {
    return (
      '<div class="eq-popup"><span class="eq-mag" style="background:' +
      color +
      '">M ' +
      fmt(e.buyukluk, 1) +
      "</span>" +
      "<table><tr><td>Tarih</td><td>" +
      esc(e.zaman.replace("T", " ").substring(0, 19)) +
      "</td></tr>" +
      "<tr><td>Lokasyon</td><td>" +
      esc(e.lokasyon) +
      "</td></tr>" +
      "<tr><td>Derinlik</td><td>" +
      fmt(e.derinlik, 1) +
      " km</td></tr>" +
      "<tr><td>Mesafe</td><td>" +
      fmt(e.distanceKm, 1) +
      " km</td></tr>" +
      "<tr><td>Enlem</td><td>" +
      fmt(e.enlem, 4) +
      "</td></tr>" +
      "<tr><td>Boylam</td><td>" +
      fmt(e.boylam, 4) +
      "</td></tr></table>" +
      '<button class="btn btn-sm btn-outline-secondary mt-2" data-detail="1">Kayıt ayrıntısı</button><div class="detail"></div></div>'
    );
  }

  // ---- KML (fay haritası) ----
  function kmlTx(el, tag) {
    var n = el.getElementsByTagName(tag)[0];
    return n ? n.textContent.trim() : "";
  }
  function kmlColor(s) {
    // KML rengi: aabbggrr
    if (!s || s.length !== 8) {
      return null;
    }
    return { color: "#" + s.substr(6, 2) + s.substr(4, 2) + s.substr(2, 2), opacity: parseInt(s.substr(0, 2), 16) / 255 };
  }
  function kmlCoords(el) {
    var n = el.getElementsByTagName("coordinates")[0],
      out = [],
      p,
      a,
      i,
      la,
      ln;
    if (!n) {
      return out;
    }
    p = n.textContent.trim().split(/\s+/);
    for (i = 0; i < p.length; i++) {
      a = p[i].split(",");
      ln = parseFloat(a[0]);
      la = parseFloat(a[1]);
      if (!isNaN(la) && !isNaN(ln)) {
        out.push([la, ln]);
      }
    }
    return out;
  }
  function kmlToLayer(txt) {
    var doc = new DOMParser().parseFromString(txt, "text/xml");
    if (doc.getElementsByTagName("parsererror").length) {
      throw new Error("Fay dosyası okunamadı (geçersiz KML).");
    }
    var styles = {},
      maps = {},
      layers = [],
      i,
      j,
      id,
      nodes,
      pairs;
    nodes = doc.getElementsByTagName("Style");
    for (i = 0; i < nodes.length; i++) {
      id = nodes[i].getAttribute("id");
      if (!id) {
        continue;
      }
      var ls = nodes[i].getElementsByTagName("LineStyle")[0],
        ps = nodes[i].getElementsByTagName("PolyStyle")[0],
        ics = nodes[i].getElementsByTagName("IconStyle")[0];
      styles[id] = {
        line: ls ? kmlColor(kmlTx(ls, "color")) : null,
        fill: ps ? kmlColor(kmlTx(ps, "color")) : null,
        icon: ics ? kmlColor(kmlTx(ics, "color")) : null,
        weight: ls ? parseFloat(kmlTx(ls, "width")) || 2 : 2,
      };
    }
    nodes = doc.getElementsByTagName("StyleMap");
    for (i = 0; i < nodes.length; i++) {
      pairs = nodes[i].getElementsByTagName("Pair");
      for (j = 0; j < pairs.length; j++) {
        if (kmlTx(pairs[j], "key") === "normal") {
          maps[nodes[i].getAttribute("id")] = kmlTx(pairs[j], "styleUrl").replace("#", "");
        }
      }
    }
    function resolve(u) {
      var s = (u || "").replace("#", "");
      if (maps[s]) {
        s = maps[s];
      }
      return styles[s] || {};
    }

    var renderer = L.canvas({ pane: "faults" }),
      pms = doc.getElementsByTagName("Placemark");
    for (i = 0; i < pms.length; i++) {
      var pm = pms[i],
        name = kmlTx(pm, "name"),
        desc = kmlTx(pm, "description")
          .replace(/<[^>]*>/g, " ")
          .substring(0, 300);
      var st = resolve(kmlTx(pm, "styleUrl")),
        items = [],
        k,
        l,
        cs;
      var base = { renderer: renderer, pane: "faults", bubblingMouseEvents: false };
      var lo = { color: st.line ? st.line.color : "#d32f2f", opacity: st.line ? st.line.opacity : 1, weight: st.weight || 2 };
      var ln = pm.getElementsByTagName("LineString"),
        pg = pm.getElementsByTagName("Polygon"),
        pt = pm.getElementsByTagName("Point");
      for (k = 0; k < ln.length; k++) {
        items.push(L.polyline(kmlCoords(ln[k]), L.extend({}, base, lo)));
      }
      for (k = 0; k < pg.length; k++) {
        items.push(
          L.polygon(
            kmlCoords(pg[k]),
            L.extend({}, base, lo, {
              fillColor: st.fill ? st.fill.color : lo.color,
              fillOpacity: st.fill ? st.fill.opacity * 0.5 : 0.1,
            }),
          ),
        );
      }
      for (k = 0; k < pt.length; k++) {
        cs = kmlCoords(pt[k]);
        if (cs.length) {
          items.push(L.circleMarker(cs[0], L.extend({}, base, { radius: 4, color: "#333", weight: 1, fillColor: st.icon ? st.icon.color : "#0288d1", fillOpacity: 0.9 })));
        }
      }
      for (k = 0; k < items.length; k++) {
        l = items[k];
        if (name || desc) {
          l.bindPopup("<b>" + esc(name) + "</b>" + (desc ? "<br>" + esc(desc) : ""));
        }
        layers.push(l);
      }
    }
    return L.featureGroup(layers);
  }
  var REPORT_TITLES = ["Özet (KPI)", "Derinlik Dağılımı", "Büyüklük Dağılımı", "Mesafe Halkaları", "En Büyük Depremler", "İl / Bölge"];

  // "41.3771, 33.7752" / "41,3771 33,7752" gibi metni koordinata çevirir
  function parseCoord(q) {
    var m = q.match(/^\s*(-?\d+\.\d+)\s*[,;]\s*(-?\d+\.\d+)\s*$/) || q.match(/^\s*(-?\d+(?:[.,]\d+)?)(?:\s*;\s*|,\s+|\s+)(-?\d+(?:[.,]\d+)?)\s*$/);
    if (!m) {
      return null;
    }
    return { lat: parseFloat(m[1].replace(",", ".")), lng: parseFloat(m[2].replace(",", ".")) };
  }
  function postJson(action, data) {
    var body = new URLSearchParams(),
      k;
    for (k in data) {
      body.append(k, data[k]);
    }
    return fetch(API + "?action=" + action, { method: "POST", body: body, cache: "no-store" })
      .then(function (r) {
        return r.json().catch(function () {
          throw new Error("Sunucudan geçersiz yanıt alındı.");
        });
      })
      .then(function (j) {
        if (!j.success) {
          throw new Error(j.message || "İstek başarısız.");
        }
        return j;
      });
  }

  var app = Vue.createApp({
    data: function () {
      return {
        settings: loadSettings(),
        draft: loadSettings(),
        center: null,
        loading: false,
        error: "",
        result: null,
        stats: null,
        radiusOptions: [5, 10, 25, 50, 100, 150,200, 500, 600, 700, 800, 900, 1000],
        limits: { maxRadiusKm: 500, maxLimit: 500 }, // sunucudan (web.config) gelir
        saveTried: false, // Kaydet'e basıldı ama sınır aşıldı
        baseOptions: BASEMAPS,
        faultsOn: false,
        faultsLoading: false,
        query: "",
        searching: false,
        imp: { password: "", start: "", end: "", loading: false, error: "", table: null, total: null },
        report: { loading: false, error: "", tables: [] },
      };
    },
    computed: {
      // Ayarlarda site sınırı aşılırsa (seçilir seçilmez) gösterilen uyarı
      limitWarn: function () {
        var d = this.draft,
          l = this.limits,
          p = [];
        if (Number(d.radiusKm) > l.maxRadiusKm) {
          p.push("Yarıçap: " + l.maxRadiusKm + " km");
        }
        if (Number(d.limit) > l.maxLimit) {
          p.push("Maks. Sonuç: " + l.maxLimit);
        }
        if (!p.length) {
          return "";
        }
        return this.saveTried
          ? "Kaydedilemedi. Lütfen değerleri düzeltin: Site sınırı " + p.join(", ") + " olarak kısıtlıdır. Daha fazlası için uygulamayı indirip kendi sunucunuza yüklemeniz gerekir."
          : "Site sınırı aşıldığı için değerler " + p.join(", ") + " olarak kısıtlanacaktır. Kaydetmek için değerleri düzeltmeniz gerekir.";
      },
    },
    mounted: function () {
      var self = this,
        s = this.settings;
      map = L.map("map", { worldCopyJump: true }).setView([s.initLat, s.initLng], s.initZoom);
      this.applyBase();
      this.loadConfig();
      var lg = L.control({ position: "bottomright" });
      lg.onAdd = function () {
        var d = L.DomUtil.create("div", "legend"),
          h = "<b>Büyüklük</b><br>";
        for (var i = 0; i < LEGEND.length; i++) {
          h += '<i style="background:' + LEGEND[i][0] + '"></i>' + LEGEND[i][1] + "<br>";
        }
        d.innerHTML = h;
        return d;
      };
      lg.addTo(map);
      map.on("click", function (ev) {
        self.center = { lat: ev.latlng.lat, lng: normLng(ev.latlng.lng) };
        self.search();
      });
      map.on("popupopen", function (ev) {
        self.bindDetail(ev.popup);
      });
      modal = new bootstrap.Modal(document.getElementById("settingsModal"));
      importModal = new bootstrap.Modal(document.getElementById("importModal"));
      reportModal = new bootstrap.Modal(document.getElementById("reportModal"));
      map.createPane("faults");
      map.getPane("faults").style.zIndex = 350; // faylar deprem noktalarının altında
    },
    methods: {
      fmt: fmt,
      search: function () {
        if (!this.center) {
          return;
        }
        var self = this,
          qs = buildQs(this.center, this.settings);
        if (this.loading && qs === lastQs) {
          return;
        } // aynı istek tekrar gönderilmez
        if (abortCtl) {
          abortCtl.abort();
        } // önceki istek iptal
        abortCtl = new AbortController();
        var ctl = abortCtl,
          id = ++seq;
        lastQs = qs;
        this.loading = true;
        this.error = "";
        Promise.all([getJson("nearby", qs, ctl.signal), getJson("stats", qs, ctl.signal)])
          .then(function (r) {
            if (id !== seq) {
              return;
            }
            self.result = r[0];
            self.stats = r[1];
            self.loading = false;
            self.render(r[0].earthquakes);
          })
          .catch(function (e) {
            if ((e && e.name === "AbortError") || id !== seq) {
              return;
            }
            self.loading = false;
            self.error = e.message || "Beklenmeyen bir hata oluştu.";
          });
      },
      clearLayers: function () {
        [circle, centerMarker, dataLayer, heatLayer].forEach(function (l) {
          if (l) {
            map.removeLayer(l);
          }
        });
        circle = centerMarker = dataLayer = heatLayer = null;
      },
      render: function (list) {
        var s = this.settings,
          c = this.center,
          i,
          e,
          m,
          pts = [];
        this.clearLayers();
        circle = L.circle([c.lat, c.lng], { radius: s.radiusKm * 1000, color: "#0d6efd", weight: 2, fillOpacity: 0.04, interactive: false }).addTo(map);
        centerMarker = L.marker([c.lat, c.lng], {
          icon: L.divIcon({ className: "", html: '<div class="center-pin"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }),
          zIndexOffset: 1000,
        }).addTo(map);
        if (s.showPoints) {
          dataLayer = s.cluster ? L.markerClusterGroup({ chunkedLoading: true }) : L.layerGroup();
          for (i = 0; i < list.length; i++) {
            e = list[i];
            var col = s.colorByMag ? magColor(e.buyukluk) : "#e53935";
            m = L.circleMarker([e.enlem, e.boylam], {
              radius: magRadius(e.buyukluk),
              color: "#333",
              weight: 1,
              fillColor: col,
              fillOpacity: 0.85,
              bubblingMouseEvents: false,
            });
            m._eq = e;
            m.bindPopup(popupHtml(e, col));
            dataLayer.addLayer(m);
          }
          dataLayer.addTo(map);
        }
        if (s.heat && L.heatLayer) {
          for (i = 0; i < list.length; i++) {
            pts.push([list[i].enlem, list[i].boylam, Math.min(1, (list[i].buyukluk || 1) / 7)]);
          }
          heatLayer = L.heatLayer(pts, { radius: 22, blur: 18 }).addTo(map);
        }
        map.fitBounds(circle.getBounds(), { padding: [20, 20] });
      },
      bindDetail: function (popup) {
        var el = popup.getElement(),
          btn = el && el.querySelector("[data-detail]"),
          eq = popup._source && popup._source._eq;
        if (!btn || !eq) {
          return;
        }
        btn.onclick = function () {
          var box = el.querySelector(".detail");
          box.textContent = "Yükleniyor...";
          var qs = "zaman=" + encodeURIComponent(eq.zaman) + "&lat=" + eq.enlem + "&lng=" + eq.boylam + (eq.buyukluk === null ? "" : "&mag=" + eq.buyukluk);
          getJson("detail", qs)
            .then(function (j) {
              var t = '<div class="mt-1">Eşleşen kayıt: <b>' + j.count + "</b></div>";
              for (var i = 0; i < j.records.length; i++) {
                t += "<div>" + esc(j.records[i].lokasyon) + " · M" + fmt(j.records[i].buyukluk, 1) + " · " + fmt(j.records[i].derinlik, 1) + " km</div>";
              }
              box.innerHTML = t;
            })
            .catch(function (e) {
              box.textContent = e.message;
            });
        };
      },
      loadConfig: function () {
        var self = this;
        getJson("config", "")
          .then(function (j) {
            var lim = { maxRadiusKm: j.maxRadiusKm, maxLimit: j.maxLimit },
              s = self.settings,
              changed = false;
            self.limits = lim;
            // Eski kayıtlı ayarlar site sınırını aşıyorsa sınıra çek
            if (s.radiusKm > lim.maxRadiusKm) {
              s.radiusKm = lim.maxRadiusKm;
              changed = true;
            }
            if (s.limit > lim.maxLimit) {
              s.limit = lim.maxLimit;
              changed = true;
            }
            if (changed) {
              try {
                localStorage.setItem(STORE_KEY, JSON.stringify(s));
              } catch (e) {
                /* yok say */
              }
            }
          })
          .catch(function () {
            /* sınırı zaten sunucu uygular */
          });
      },
      // Maks. sonuç kaydırıcısı: 0 -> 50, sonra 100'er artarak 50000'e kadar (1..500)
      limitToIdx: function (v) {
        v = Number(v) || 0;
        return v <= 50 ? 0 : Math.min(500, Math.round(v / 100));
      },
      idxToLimit: function (i) {
        i = parseInt(i, 10) || 0;
        return i <= 0 ? 50 : i * 100;
      },
      openSettings: function () {
        this.saveTried = false;
        this.draft = copy(this.settings);
        modal.show();
      },
      resetSettings: function () {
        this.saveTried = false;
        this.draft = copy(DEFAULTS);
        this.draft.limit = Math.min(DEFAULTS.limit, this.limits.maxLimit);
        this.draft.radiusKm = Math.min(DEFAULTS.radiusKm, this.limits.maxRadiusKm);
      },
      saveSettings: function () {
        var d = copy(this.draft);
        var lim = parseInt(d.limit, 10) || DEFAULTS.limit,
          rad = Number(d.radiusKm) || DEFAULTS.radiusKm;
        if (lim > this.limits.maxLimit || rad > this.limits.maxRadiusKm) {
          this.saveTried = true; // kaydetme, düzeltme iste
          var body = document.querySelector("#settingsModal .modal-body");
          if (body) {
            body.scrollTop = 0; // uyarı kutusu görünsün
          }
          return;
        }
        d.limit = Math.max(1, lim);
        d.radiusKm = rad;
        this.settings = d;
        this.applyBase();
        try {
          localStorage.setItem(STORE_KEY, JSON.stringify(d));
        } catch (e) {
          /* yok say */
        }
        modal.hide();
        if (this.center) {
          this.search();
        }
      },
      applyBase: function () {
        var id = this.settings.baseMap,
          b = BASEMAPS[0],
          i,
          layers;
        for (i = 0; i < BASEMAPS.length; i++) {
          if (BASEMAPS[i].id === id) {
            b = BASEMAPS[i];
          }
        }
        if (baseLayer) {
          map.removeLayer(baseLayer);
        }

        layers = [
          L.tileLayer(b.url, {
            maxZoom: 20,
            maxNativeZoom: b.max,
            attribution: b.attr,
            subdomains: b.sub || "abc",
            className: b.className || "",
            zIndex: 1,
          }),
        ];

        if (b.labels) {
          layers.push(L.tileLayer(b.labels, { maxZoom: 20, maxNativeZoom: b.max, zIndex: 2 }));
        }
        baseLayer = L.layerGroup(layers).addTo(map);
      },
      changeBase: function () {
        this.applyBase();
        try {
          localStorage.setItem(STORE_KEY, JSON.stringify(this.settings));
        } catch (e) {
          /* yok say */
        }
      },
      locateMe: function () {
        var self = this;
        if (!navigator.geolocation) {
          this.error = "Tarayıcı konum özelliğini desteklemiyor.";
          return;
        }
        this.loading = true;
        this.error = "";
        navigator.geolocation.getCurrentPosition(
          function (p) {
            self.loading = false;
            self.center = { lat: p.coords.latitude, lng: p.coords.longitude };
            self.search();
          },
          function (err) {
            self.loading = false;
            self.error = err.code === 1 ? "Konum izni verilmedi." : "Konum alınamadı (HTTPS veya localhost gerekir).";
          },
          { enableHighAccuracy: true, timeout: 10000 },
        );
      },
      searchPlace: function () {
        var self = this,
          q = String(this.query || "").trim(),
          c;
        if (!q) {
          return;
        }
        c = parseCoord(q);
        if (c) {
          if (c.lat < -90 || c.lat > 90 || c.lng < -180 || c.lng > 180) {
            this.error = "Koordinat geçersiz: enlem -90..90, boylam -180..180 olmalı.";
            return;
          }
          this.error = "";
          this.center = { lat: c.lat, lng: c.lng };
          this.search();
          return;
        }
        this.searching = true;
        this.error = "";
        fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=tr&q=" + encodeURIComponent(q))
          .then(function (r) {
            if (!r.ok) {
              throw new Error("Yer arama servisine ulaşılamadı (HTTP " + r.status + ").");
            }
            return r.json();
          })
          .then(function (list) {
            self.searching = false;
            if (!list.length) {
              self.error = '"' + q + '" bulunamadı. Daha ayrıntılı yazmayı veya koordinat girmeyi dene.';
              return;
            }
            self.center = { lat: parseFloat(list[0].lat), lng: parseFloat(list[0].lon) };
            self.search();
          })
          .catch(function (e) {
            self.searching = false;
            self.error = e.message || "Yer araması başarısız.";
          });
      },
      openImport: function () {
        var d = new Date(),
          p = function (n) {
            return (n < 10 ? "0" : "") + n;
          },
          ym = d.getFullYear() + "-" + p(d.getMonth() + 1);
        this.imp = { password: "", start: ym + "-01", end: ym + "-" + p(d.getDate()), loading: false, error: "", table: null, total: null };
        importModal.show();
      },
      runImport: function () {
        var self = this,
          m = this.imp;
        if (m.loading) {
          return;
        }
        if (!m.password || !m.start || !m.end) {
          m.error = "Şifre, başlangıç ve bitiş tarihi zorunludur.";
          return;
        }
        if (m.start > m.end) {
          m.error = "Başlangıç tarihi bitiş tarihinden büyük olamaz.";
          return;
        }
        m.loading = true;
        m.error = "";
        m.table = null;
        m.total = null;
        postJson("import", { sifre: m.password, baslangic: m.start, son: m.end })
          .then(function (j) {
            var t = j.tables && j.tables[0],
              ie,
              is,
              tot = { ek: 0, sil: 0 };
            m.loading = false;
            m.password = "";
            if (!t || !t.columns.length) {
              m.error = "Prosedür sonuç döndürmedi.";
              return;
            }
            ie = t.columns.indexOf("Eklenen");
            is = t.columns.indexOf("Silinen");
            t.rows.forEach(function (r) {
              tot.ek += ie >= 0 ? Number(r[ie]) || 0 : 0;
              tot.sil += is >= 0 ? Number(r[is]) || 0 : 0;
            });
            m.table = t;
            m.total = tot;
            if (self.center) {
              self.search();
            }
          })
          .catch(function (e) {
            m.loading = false;
            m.error = e.message || "Veri çekilemedi.";
          });
      },
      printReport: function () {
        var src = document.getElementById("reportBody"),
          old = document.getElementById("printFrame"),
          f,
          w,
          d,
          printed = false,
          title;
        if (!src || !this.center) {
          return;
        }
        if (old) {
          old.parentNode.removeChild(old);
        }
        title = "Deprem Raporu - " + fmt(this.center.lat, 4) + ", " + fmt(this.center.lng, 4) + " - " + this.settings.radiusKm + " km - " + new Date().toLocaleString("tr-TR");
        f = document.createElement("iframe");
        f.id = "printFrame";
        f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
        document.body.appendChild(f);
        w = f.contentWindow;
        d = w.document;
        function go() {
          if (printed) {
            return;
          }
          printed = true;
          w.focus();
          w.print();
        }
        f.onload = go;
        d.open();
        d.write(
          '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(title) + "</title>" +
            '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css">' +
            "<style>@page{size:A4 landscape;margin:10mm}body{padding:8px;font-size:11px}h5{margin-bottom:10px}h6{margin-top:14px;font-weight:700}" +
            "th,td{padding:2px 4px!important;font-size:10.5px}thead{display:table-header-group}tr{page-break-inside:avoid}</style></head><body><h5>" +
            esc(title) + "</h5>" + src.innerHTML + "</body></html>"
        );
        d.close();
        setTimeout(go, 2500); // stil dosyası gecikirse yedek
      },
      openReport: function () {
        if (!this.center) {
          return;
        }
        var r = this.report,
          ctl;
        r.loading = true;
        r.error = "";
        r.tables = [];
        reportModal.show();
        if (reportCtl) {
          reportCtl.abort();
        }
        reportCtl = ctl = new AbortController();
        getJson("report", buildQs(this.center, this.settings), ctl.signal)
          .then(function (j) {
            var named = j.tables.length === REPORT_TITLES.length;
            r.tables = j.tables.map(function (t, i) {
              return { title: named ? REPORT_TITLES[i] : "Sonuç " + (i + 1), columns: t.columns, rows: t.rows, vertical: t.rows.length === 1 && t.columns.length > 4 };
            });
            r.loading = false;
          })
          .catch(function (e) {
            if (e && e.name === "AbortError") {
              return;
            }
            r.loading = false;
            r.error = e.message || "Rapor alınamadı.";
          });
      },
      sortReportByTime: function (t) {
        var iZam = t.columns.indexOf("Zaman");
        if (iZam < 0 || !t.rows || !t.rows.length) {
          return;
        }
        var dir = t.sortDir === "desc" ? "asc" : "desc";
        t.sortDir = dir;
        function key(v) {
          var s = String(v || "").trim();
          var m = s.match(/^M\.?Ö\.?\s*(\d+)/i);
          if (m) {
            return -Number(m[1]);
          }
          var d = Date.parse(s.replace(" ", "T"));
          return isNaN(d) ? 0 : d;
        }
        t.rows.sort(function (a, b) {
          var ka = key(a[iZam]),
            kb = key(b[iZam]);
          return dir === "desc" ? kb - ka : ka - kb;
        });
      },
      focusReportQuake: function (t, row) {
        var iLat = t.columns.indexOf("Enlem"),
          iLon = t.columns.indexOf("Boylam"),
          iLok = t.columns.indexOf("Lokasyon"),
          iZam = t.columns.indexOf("Zaman"),
          iMag = t.columns.indexOf("Büyüklük"),
          iDep = t.columns.indexOf("Derinlik (km)"),
          iMes = t.columns.indexOf("Mesafe (km)"),
          iHis = t.columns.indexOf("Konum Hissedilen");
        var lat = iLat >= 0 ? Number(row[iLat]) : NaN;
        var lon = iLon >= 0 ? Number(row[iLon]) : NaN;
        if (isNaN(lat) || isNaN(lon)) {
          return;
        }
        reportModal.hide();
        var targetZoom = Math.max(map.getZoom(), 10);
        map.setView([lat, lon], targetZoom, { animate: true });
        var mag = iMag >= 0 ? row[iMag] : null;
        var html =
          '<div class="eq-popup"><span class="eq-mag" style="background:' +
          magColor(mag) +
          '">M ' +
          fmt(mag, 1) +
          "</span>" +
          "<table><tr><td>Tarih</td><td>" +
          esc(iZam >= 0 ? row[iZam] : "-") +
          "</td></tr><tr><td>Lokasyon</td><td>" +
          esc(iLok >= 0 ? row[iLok] : "-") +
          "</td></tr><tr><td>Derinlik</td><td>" +
          fmt(iDep >= 0 ? row[iDep] : null, 1) +
          " km</td></tr><tr><td>Mesafe</td><td>" +
          fmt(iMes >= 0 ? row[iMes] : null, 1) +
          " km</td></tr><tr><td>Hissedilen</td><td>" +
          fmt(iHis >= 0 ? row[iHis] : null, 1) +
          "</td></tr></table></div>";
        L.popup().setLatLng([lat, lon]).setContent(html).openOn(map);
      },
      cell: function (v, col) {
        if (v === null || v === undefined || v === "") {
          return "-";
        }
        if (typeof v === "number") {
          return col === "Yıl" ? String(v) : v.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
        }
        if (/^\d{4}-\d\d-\d\dT/.test(v)) {
          return v.replace("T", " ").substring(0, 19);
        }
        return v;
      },
      toggleFaults: function () {
        var self = this;
        if (this.faultsOn) {
          map.removeLayer(faultLayer);
          this.faultsOn = false;
          return;
        }
        if (faultLayer) {
          faultLayer.addTo(map);
          this.faultsOn = true;
          return;
        }
        this.faultsLoading = true;
        this.error = "";
        fetch(FAY_URL)
          .then(function (r) {
            if (!r.ok) {
              throw new Error(FAY_URL + " okunamadı (HTTP " + r.status + ").");
            }
            return r.text();
          })
          .then(function (txt) {
            faultLayer = kmlToLayer(txt);
            faultLayer.addTo(map);
            self.faultsOn = true;
            self.faultsLoading = false;
          })
          .catch(function (e) {
            self.faultsLoading = false;
            self.error = e.message || "Faylar yüklenemedi.";
          });
      },
      goHome: function () {
        map.setView([this.settings.initLat, this.settings.initLng], this.settings.initZoom);
      },
      clearAll: function () {
        if (abortCtl) {
          abortCtl.abort();
        }
        seq++;
        lastQs = "";
        this.clearLayers();
        this.center = null;
        this.result = null;
        this.stats = null;
        this.loading = false;
        this.error = "";
      },
    },
  });
  app.mount("#app");
})();
