/**
 * The companion page (plan, section 22.1, item 2): one HTML file and one
 * script, for a tablet or phone beside the simulator. It pairs once with
 * the code the app shows, keeps the token, and polls the state. Every
 * value goes in with textContent: nothing from the data becomes HTML.
 */
import { CompanionKeys, type CompanionKey } from './companion.constants';

/** Strings as JSON inside the page; "<" escaped so it cannot close the script element. */
function stringsJson(t: (key: CompanionKey) => string): string {
  const strings = Object.fromEntries(CompanionKeys.map((key) => [key, t(key)]));
  return JSON.stringify(strings).replace(/</gu, '\\u003c');
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"]/gu, (char) => `&#${char.charCodeAt(0)};`);

const Style = `
body{font-family:system-ui,sans-serif;margin:0;background:#101418;color:#e8ecf0;font-size:17px}
main{max-width:760px;margin:0 auto;padding:16px}
h1{font-size:20px;margin:0 0 8px}h2{font-size:17px;margin:18px 0 6px;color:#9fb3c8}
.card{background:#1a2128;border-radius:10px;padding:12px 14px;margin:10px 0}
.big{font-size:28px;font-weight:700;letter-spacing:.5px}
.muted{color:#8a97a5}.warn{color:#f2b84b}.ok{color:#5fd38d}
.sight{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;padding:4px 0}
.sight .arrow{display:inline-block;width:1.2em;text-align:center;color:#7cc4ff}
.sight .name{font-weight:600}
.sight .look{flex-basis:100%;font-size:15px}
.strip{display:block;width:100%;height:90px;background:#16202a;border-radius:6px}
.ends{display:flex;justify-content:space-between}
table{border-collapse:collapse;width:100%}td{padding:3px 6px;border-bottom:1px solid #26303a}
code,.mono{font-family:ui-monospace,Consolas,monospace}
input,button{font-size:20px;padding:8px 12px;border-radius:8px;border:1px solid #3a4652;background:#0c1014;color:#e8ecf0}
button{background:#2563eb;border-color:#2563eb}
`;

export function companionPage(
  t: (key: CompanionKey) => string,
  language: string,
): { readonly html: string; readonly script: string } {
  const html = `<!doctype html>
<html lang="${escapeHtml(language)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(t('companion.title'))}</title>
<style>${Style}</style>
</head>
<body>
<main id="app"><p class="muted">…</p></main>
<script type="application/json" id="strings">${stringsJson(t)}</script>
<script src="/companion.js"></script>
</body>
</html>
`;
  return { html, script: CompanionScript };
}

/** The page's script: plain browser JavaScript, no framework. */
const CompanionScript = `'use strict';
(function () {
  var S = JSON.parse(document.getElementById('strings').textContent);
  var TokenKey = 'xtour-companion-token';
  var PollMs = 5000;
  var app = document.getElementById('app');
  function el(tag, text, cls) {
    var node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (cls) node.className = cls;
    return node;
  }
  function add(parent, child) { parent.appendChild(child); return child; }
  function clear() { while (app.firstChild) app.removeChild(app.firstChild); }
  function time(iso) {
    var d = new Date(iso);
    return ('0' + d.getUTCHours()).slice(-2) + ':' + ('0' + d.getUTCMinutes()).slice(-2) + 'Z';
  }
  function pairWith(code) {
    fetch('/pair', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: code }) })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (body) { localStorage.setItem(TokenKey, body.token); poll(); })
      .catch(function () { pairForm(S['companion.wrongCode']); });
  }
  function pairForm(message) {
    clear();
    add(app, el('h1', S['companion.title']));
    add(app, el('p', S['companion.pairIntro'], 'muted'));
    var form = add(app, el('form'));
    var input = add(form, el('input'));
    input.inputMode = 'numeric'; input.autocomplete = 'off'; input.maxLength = 6;
    input.placeholder = S['companion.code'];
    form.appendChild(document.createTextNode(' '));
    add(form, el('button', S['companion.pair']));
    if (message) add(app, el('p', message, 'warn'));
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      pairWith(input.value);
    });
  }
  function airport(parent, a, title) {
    var card = add(parent, el('div', null, 'card'));
    add(card, el('div', title, 'muted'));
    add(card, el('div', a.ident + ' ' + a.name, 'big'));
    if (a.elevationFeet !== null) add(card, el('div', S['companion.elevation'] + ': ' + a.elevationFeet + ' ft'));
    if (a.runways.length > 0) {
      add(card, el('div', S['companion.runways'] + ': ' + a.runways.map(function (r) {
        return r.name + ' (' + r.lengthMeters + ' m, ' + r.surface + ')';
      }).join(', ')));
    }
    if (a.frequencies.length > 0) {
      var table = add(card, el('table'));
      a.frequencies.forEach(function (f) {
        var row = add(table, el('tr'));
        add(row, el('td', f.kind, 'muted'));
        add(row, el('td', f.megahertz.toFixed(3), 'mono'));
        add(row, el('td', f.name));
      });
    }
  }
  function leg(title, l) {
    add(app, el('h2', title + ' · ' + S['companion.leg'] + ' ' + (l.index + 1)));
    if (l.positioning) add(app, el('p', S['companion.positioning'], 'warn'));
    if (l.timetable) add(app, el('p', S['companion.timetable'] + ': ' + l.timetable));
    add(app, el('p', Math.round(l.distanceNm) + ' NM · ' + Math.round(l.courseMagnetic) + '° · '
      + l.minutes + ' min · ' + time(l.departAt) + ' → ' + time(l.arriveAt), 'mono'));
    airport(app, l.to, S['companion.to']);
    if (l.alternates.length > 0) {
      add(app, el('div', S['companion.alternates'] + ': ' + l.alternates.map(function (a) {
        return a.ident + ' ' + a.name + ' (' + Math.round(a.distanceNm) + ' NM, ' + Math.round(a.bearingMagnetic) + '°)';
      }).join(' · ')));
    }
  }
  var SvgNs = 'http://www.w3.org/2000/svg';
  function svg(parent, name, attrs) {
    var node = document.createElementNS(SvgNs, name);
    Object.keys(attrs).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    parent.appendChild(node);
    return node;
  }
  // The ground under the leg, the aircraft on it, the highest ground ahead.
  function strip(state) {
    var s = state.strip;
    if (!s || s.distanceNm <= 0) return;
    var card = add(app, el('div', null, 'card'));
    var top = Math.max(2000, s.highest.elevationFeet, s.aircraft ? s.aircraft.altitudeFeet : 0) * 1.2;
    var x = function (nm) { return (nm / s.distanceNm) * 1000; };
    var y = function (ft) { return 100 - (ft / top) * 100; };
    var d = 'M0 100' + s.samples.map(function (p) {
      return 'L' + Math.round(x(p.alongNm)) + ' ' + Math.round(y(p.elevationFeet));
    }).join('') + 'L1000 100Z';
    var chart = svg(card, 'svg', { viewBox: '0 0 1000 100', preserveAspectRatio: 'none', 'class': 'strip' });
    svg(chart, 'path', { d: d, fill: '#8a6f4d' });
    if (s.aircraft) {
      svg(chart, 'line', { x1: x(s.aircraft.alongNm), x2: x(s.aircraft.alongNm), y1: 0, y2: 100,
        stroke: '#7cc4ff', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' });
      svg(chart, 'line', { x1: 0, x2: 1000, y1: y(s.aircraft.altitudeFeet), y2: y(s.aircraft.altitudeFeet),
        stroke: '#7cc4ff', 'stroke-dasharray': '6 4', 'vector-effect': 'non-scaling-stroke' });
    }
    var ends = add(card, el('div', null, 'muted ends'));
    add(ends, el('span', state.current.from.ident));
    add(ends, el('span', state.current.to.ident));
    if (s.aircraft && s.highestAhead) {
      add(card, el('div', S['companion.groundAhead']
        .replace('{{feet}}', String(s.highestAhead.elevationFeet))
        .replace('{{distance}}', String(Math.round(s.highestAhead.alongNm - s.aircraft.alongNm))), 'muted'));
    }
  }
  function sights(state) {
    if (!state.sights || state.sights.length === 0) return;
    add(app, el('h2', S['companion.sights']));
    var card = add(app, el('div', null, 'card'));
    state.sights.forEach(function (s) {
      var row = add(card, el('div', null, s.over ? 'ok sight' : 'sight'));
      // The arrow points where to look, from the nose.
      var arrow = add(row, el('span', '▲', 'arrow'));
      arrow.style.transform = 'rotate(' + s.relativeBearing + 'deg)';
      add(row, el('span', (s.stars > 0 ? '★★★'.slice(0, s.stars) + ' ' : '') + s.name, 'name'));
      add(row, el('span', s.over ? S['companion.below']
        : S['companion.clock'].replace('{{clock}}', String(s.clock)) + ' · ' + s.distanceNm + ' NM'
          + (s.minutes === null ? '' : ' · ' + s.minutes + ' min'), 'muted'));
      if (s.look) add(row, el('span', s.look, 'muted look'));
    });
  }
  function badges(state) {
    if (!state.newBadges || state.newBadges.length === 0) return;
    add(app, el('h2', S['companion.newBadges']));
    var card = add(app, el('div', null, 'card'));
    state.newBadges.forEach(function (b) {
      add(card, el('div', b.levels > 1 ? b.name + ' ' + b.level + '/' + b.levels : b.name, 'ok'));
    });
  }
  function render(state) {
    clear();
    if (state.tour === null) {
      add(app, el('h1', S['companion.title']));
      add(app, el('p', S['companion.noTour'], 'muted'));
      badges(state);
      return;
    }
    add(app, el('h1', state.tour.name));
    add(app, el('p', state.tour.completed + ' / ' + state.tour.legs + ' · ' + state.tour.rules.flightRules, 'muted'));
    if (state.flight !== null) {
      add(app, el('p', S['companion.flight'] + ': ' + state.flight.state + ' · ' + state.flight.airborneMinutes
        + ' min · ' + state.flight.distanceNm + ' NM', 'ok'));
    }
    badges(state);
    if (state.current === null) add(app, el('p', S['companion.allDone'], 'ok'));
    else leg(S['companion.current'], state.current);
    strip(state);
    sights(state);
    if (state.liveRules.length > 0) {
      add(app, el('h2', S['companion.rules']));
      var rules = add(app, el('div', null, 'card'));
      state.liveRules.forEach(function (rule) {
        var name = 'flights.rule' + rule.rule.split('-').map(function (part) {
          return part.charAt(0).toUpperCase() + part.slice(1);
        }).join('');
        var stateKey = { passing: 'rulePassing', broken: 'ruleBroken', 'after-landing': 'ruleAfterLanding', shown: 'ruleShown' }[rule.state];
        var style = rule.state === 'broken' ? 'warn' : rule.state === 'passing' ? 'ok' : 'muted';
        add(rules, el('div', S[name] + ': ' + S['companion.' + stateKey]
          + (rule.detail === null ? '' : ' (' + rule.detail + ')'), style));
      });
    }
    add(app, el('h2', S['companion.weather']));
    add(app, el('p', state.metar === null ? S['companion.noWeather'] : state.metar.raw, 'mono'));
    if (state.next !== null) leg(S['companion.next'], state.next);
    add(app, el('h2', S['companion.checklist']));
    var list = add(app, el('div', null, 'card'));
    state.checklist.forEach(function (line) {
      add(list, el('div', (line.outcome === null ? '☐ ' : '☑ ') + (line.index + 1) + '. '
        + line.from + ' → ' + line.to, line.outcome === null ? '' : 'muted'));
    });
    add(app, el('p', S['companion.updated'] + ' ' + time(state.at), 'muted'));
  }
  var timer = null;
  function poll() {
    if (timer !== null) clearTimeout(timer);
    var token = localStorage.getItem(TokenKey);
    if (!token) { pairForm(); return; }
    fetch('/state', { headers: { authorization: 'Bearer ' + token } })
      .then(function (r) {
        if (r.status === 401) { localStorage.removeItem(TokenKey); pairForm(); return null; }
        return r.ok ? r.json() : Promise.reject(r.status);
      })
      .then(function (state) {
        if (state === null) return;
        render(state);
        timer = setTimeout(poll, PollMs);
      })
      .catch(function () {
        add(app, el('p', S['companion.offline'], 'warn'));
        timer = setTimeout(poll, PollMs);
      });
  }
  // The app's QR code carries the pairing code after #: pair with it, then drop it from the address.
  var fromQr = /[#&]code=([0-9]+)/.exec(location.hash);
  if (fromQr) {
    history.replaceState(null, '', location.pathname);
    if (!localStorage.getItem(TokenKey)) { pairWith(fromQr[1]); return; }
  }
  poll();
})();
`;
