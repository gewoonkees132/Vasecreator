// What the handles on the pot share (render/handles.js, render/gizmos.js),
// which are DOM elements over the canvas: the plane they are drawn and
// dragged in, their styles and the SVG for their lines.

import * as THREE from 'three';

/**
 * The vertical plane through the pot's axis that turns to face the camera, so
 * a handle in it can be dragged from any viewing angle. A place in it is a
 * height z and a radius r, from the axis towards the right of the screen.
 * refresh() turns it to the camera and finds the canvas on the page: call it
 * before the others.
 * @param {import('./beads.js').BeadRenderer} renderer
 * @param {HTMLElement} overlayEl covers the canvas; positions are in its CSS px
 */
export function createFacingPlane(renderer, overlayEl) {
  /** The screen-right direction in XY. */
  const side = new THREE.Vector3(1, 0, 0);
  /** Where the canvas' top-left corner lies in the overlay. */
  const offset = { x: 0, y: 0 };
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const point = new THREE.Vector3();

  /** Where a point in space shows, and whether it is behind the camera. */
  function toScreen(x, y, z) {
    const p = renderer.worldToCanvas(point.set(x, y, z));
    p.x += offset.x;
    p.y += offset.y;
    return p;
  }

  return {
    side,
    offset,
    refresh() {
      const cam = renderer.camera;
      cam.updateMatrixWorld();
      side.setFromMatrixColumn(cam.matrixWorld, 0);
      side.z = 0;
      if (side.lengthSq() < 1e-10) side.set(1, 0, 0);
      side.normalize();
      plane.normal.set(-side.y, side.x, 0);
      const cr = renderer.canvas.getBoundingClientRect();
      const or = overlayEl.getBoundingClientRect();
      offset.x = cr.left - or.left;
      offset.y = cr.top - or.top;
    },
    toScreen,
    /** Where a place in the plane shows (toScreen). */
    place: (r, z) => toScreen(side.x * r, side.y * r, z),
    /** The place in the plane under a pointer, or null. */
    at(clientX, clientY) {
      const hit = renderer.rayFromClient(clientX, clientY).intersectPlane(plane, point);
      return hit && { z: hit.z, r: hit.x * side.x + hit.y * side.y };
    },
  };
}

/** An SVG element with a class of the module's own. */
export function svgElement(name, cls) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  el.setAttribute('class', cls);
  return el;
}

/** Adds a module's own rules to the page, once: the stylesheets belong to the UI. */
export function injectStyle(id, css) {
  if (document.getElementById(id)) return;
  const style = document.createElement('style');
  style.id = id;
  style.textContent = css;
  document.head.append(style);
}
