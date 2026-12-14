/* Demo catalog: fictional channels and titles, no stream URLs. Used to explore the UI. */
(function (window) {
  'use strict';
  var LIVE = { 'demo-news': ['Prime News', 'World Report', 'Daily Focus', 'Metro 24', 'Global Wire', 'Market Watch', 'City Desk', 'Weather Now', 'Morning Brief', 'Night Edition'],
    'demo-sport': ['Arena Sport', 'Motors Live', 'Goal TV', 'Court Side', 'Summit Sport', 'Ocean Sports', 'Track & Field', 'Ice Arena', 'Fight Night'],
    'demo-cinema': ['Cinema Premiere', 'Classic Movies', 'Noir Channel', 'Family Films', 'Action Max', 'Indie Screen'],
    'demo-kids': ['Kids Planet', 'Junior Lab', 'Cartoon Garden', 'Little Explorers'] };
  var CATS = { 'demo-news': 'News', 'demo-sport': 'Sport', 'demo-cinema': 'Cinema', 'demo-kids': 'Kids' };
  var MOVIES = ['The Last Horizon', 'Neon City', 'The Quiet Sea', 'Red Vector', 'Paper Moons', 'Silent Frequency', 'Glass Harbor', 'Northern Lights', 'Iron Valley', 'Blue Meridian', 'The Long Road', 'Midnight Garden', 'Copper Sky', 'Hidden Tide', 'Echo Park', 'Winter Signal', 'Golden Hour', 'Far Shore', 'Static Bloom', 'Lantern Street', 'Open Water', 'High Desert', 'Velvet Storm', 'Second Sun'];
  var SERIES = ['Orbit Station', 'Hidden Signals', 'North District', 'Harbor Lights', 'The Archive', 'Small Hours', 'Parallel Lines', 'Coastline'];
  var data = { live: { categories: [], items: {} }, movies: { categories: [], items: {} }, series: { categories: [], items: {} } };
  var num = 100;
  Object.keys(LIVE).forEach(function (cat) {
    data.live.categories.push({ category_id: cat, category_name: CATS[cat] });
    num = Math.ceil(num / 100) * 100 + 1;
    data.live.items[cat] = LIVE[cat].map(function (name, i) { return { stream_id: 'd' + (num + i), num: String(num + i), name: name, stream_icon: '', category_id: cat }; });
  });
  [['demo-action', 'Action'], ['demo-drama', 'Drama'], ['demo-scifi', 'Sci-Fi']].forEach(function (c, ci) {
    data.movies.categories.push({ category_id: c[0], category_name: c[1] });
    data.movies.items[c[0]] = MOVIES.filter(function (_, i) { return i % 3 === ci || ci === 0; }).map(function (name, i) {
      return { stream_id: 'm' + (MOVIES.indexOf(name) + 1), name: name, year: String(2018 + (MOVIES.indexOf(name) % 8)), category_id: c[0], rating: String(6 + (i % 4)) };
    });
  });
  [['demo-mystery', 'Mystery'], ['demo-space', 'Space']].forEach(function (c, ci) {
    data.series.categories.push({ category_id: c[0], category_name: c[1] });
    data.series.items[c[0]] = SERIES.filter(function (_, i) { return i % 2 === ci; }).map(function (name) {
      return { series_id: 's' + (SERIES.indexOf(name) + 1), name: name, year: String(2019 + (SERIES.indexOf(name) % 6)), category_id: c[0] };
    });
  });
  window.VIPTVMock = {
    categories: function (kind) { return data[kind] ? data[kind].categories.slice() : []; },
    all: function (kind) {
      var seen = Object.create(null), out = [];
      (data[kind] ? data[kind].categories : []).forEach(function (c) {
        data[kind].items[c.category_id].forEach(function (x) { var id = x.stream_id || x.series_id; if (!seen[id]) { seen[id] = true; out.push(JSON.parse(JSON.stringify(x))); } });
      });
      return out;
    },
    items: function (kind, categoryId) { return data[kind] && data[kind].items[categoryId] ? JSON.parse(JSON.stringify(data[kind].items[categoryId])) : []; },
    series: function (id) {
      var episodes = {};
      for (var s = 1; s <= 2; s++) {
        episodes[s] = [];
        for (var e = 1; e <= 8; e++) episodes[s].push({ id: id + '-s' + s + 'e' + e, title: 'Episode ' + e, episode_num: e, season: s });
      }
      return { info: {}, episodes: episodes };
    }
  };
}(window));
