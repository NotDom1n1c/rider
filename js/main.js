/* RIDER — bootstrap */
window.addEventListener('DOMContentLoaded', function () {
  const R = window.RIDER;
  R.Store.load();
  const canvas = document.getElementById('game-canvas');
  R.Game.init(canvas);
  R.UI.init();                 // sets Game.onEnd = UI.onGameEnd (only fires in real play)
  R.Game.start('menu', {});    // attract-mode background scene behind the menu
  const link = () => { if (R.Game.v3) R.Workshop.fromLink(); };
  link();
  // the 3D files did not arrive (bad connection): the 2D game is already running, try once more in the background
  if (!R.View3D && !/[?&]2d\b/.test(location.search)) setTimeout(() => {
    import(new URL('js/three/view.js?again', document.baseURI).href).then(() => {
      const G = R.Game; if (!R.View3D || R.UI.current !== 'menu') return;
      try { G.v3 = R.View3D.init(G) ? R.View3D : null; } catch (e) { G.v3 = null; }
      R.UI.renderMenu(); link();
    }, () => {});
  }, 600);
  window.addEventListener('hashchange', () => { if (R.Game.v3 && R.UI.current !== 'play') R.Workshop.fromLink(); });
  R.Game.setHold(false);       // background bike just cruises & auto-levels; it can never crash
});
