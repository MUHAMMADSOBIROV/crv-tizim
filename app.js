
// Built-in Offline React 18 Compatible Runtime Fallback (activates automatically if CDN is offline)
if (typeof window.React === 'undefined' || typeof window.ReactDOM === 'undefined') {
  (function() {
    const SVG_TAGS = new Set(['svg', 'path', 'rect', 'circle', 'line', 'polyline', 'polygon', 'g', 'text', 'defs', 'linearGradient', 'stop']);
    const FRAGMENT = Symbol('Fragment');
    const hookMap = new Map();
    const effectQueue = [];
    let currentHookKey = '';
    let currentHookIndex = 0;
    let rootRenderFn = null;
    let isRendering = false;
    let pendingRender = false;

    function scheduleRender() {
      if (isRendering) {
        pendingRender = true;
        return;
      }
      if (rootRenderFn) rootRenderFn();
    }

    function createElement(type, props, ...children) {
      const flatChildren = [];
      const flatten = (arr) => {
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          if (Array.isArray(c)) flatten(c);
          else if (c !== null && c !== undefined && c !== false && c !== true) flatChildren.push(c);
        }
      };
      flatten(children);
      const finalProps = Object.assign({}, props || {});
      if (flatChildren.length === 1) finalProps.children = flatChildren[0];
      else if (flatChildren.length > 1) finalProps.children = flatChildren;
      return { type: type || FRAGMENT, props: finalProps, key: finalProps.key ?? null };
    }

    function getHooksForCurrent() {
      if (!hookMap.has(currentHookKey)) hookMap.set(currentHookKey, []);
      return hookMap.get(currentHookKey);
    }

    function useState(initial) {
      const hooks = getHooksForCurrent();
      const idx = currentHookIndex++;
      const key = currentHookKey;
      if (idx >= hooks.length) {
        hooks[idx] = typeof initial === 'function' ? initial() : initial;
      }
      const setState = (updater) => {
        const list = hookMap.get(key);
        if (!list) return;
        const nextVal = typeof updater === 'function' ? updater(list[idx]) : updater;
        if (nextVal !== list[idx]) {
          list[idx] = nextVal;
          scheduleRender();
        }
      };
      return [hooks[idx], setState];
    }

    function useRef(initial) {
      const hooks = getHooksForCurrent();
      const idx = currentHookIndex++;
      if (idx >= hooks.length) {
        hooks[idx] = { current: initial };
      }
      return hooks[idx];
    }

    function useMemo(factory, deps) {
      const hooks = getHooksForCurrent();
      const idx = currentHookIndex++;
      const prev = hooks[idx];
      if (!prev || !deps || !prev.deps || deps.some((d, i) => d !== prev.deps[i])) {
        const val = factory();
        hooks[idx] = { val, deps };
        return val;
      }
      return prev.val;
    }

    function useEffect(effect, deps) {
      const hooks = getHooksForCurrent();
      const idx = currentHookIndex++;
      const prev = hooks[idx];
      if (!prev || !deps || !prev.deps || deps.some((d, i) => d !== prev.deps[i])) {
        hooks[idx] = { deps, cleanup: prev ? prev.cleanup : null };
        effectQueue.push(() => {
          if (hooks[idx].cleanup && typeof hooks[idx].cleanup === 'function') {
            try { hooks[idx].cleanup(); } catch {}
          }
          const c = effect();
          if (typeof c === 'function') hooks[idx].cleanup = c;
        });
      }
    }

    function toArray(children) {
      if (children === null || children === undefined || children === false || children === true) return [];
      return Array.isArray(children) ? children.flat() : [children];
    }

    function renderVNode(vnode, path, inSvg) {
      if (vnode === null || vnode === undefined || typeof vnode === 'boolean') {
        return document.createTextNode('');
      }
      if (typeof vnode === 'string' || typeof vnode === 'number') {
        return document.createTextNode(String(vnode));
      }
      if (Array.isArray(vnode)) {
        const frag = document.createDocumentFragment();
        vnode.forEach((child, i) => frag.appendChild(renderVNode(child, path + '/' + i, inSvg)));
        return frag;
      }
      if (vnode.type === FRAGMENT) {
        const frag = document.createDocumentFragment();
        const ch = toArray(vnode.props?.children);
        ch.forEach((child, i) => frag.appendChild(renderVNode(child, path + '/f' + i, inSvg)));
        return frag;
      }
      if (typeof vnode.type === 'function') {
        const prevKey = currentHookKey;
        const prevIdx = currentHookIndex;
        const compName = vnode.type.name || 'Comp';
        currentHookKey = path + ':' + compName + (vnode.key !== null ? '#' + vnode.key : '');
        currentHookIndex = 0;
        let out = null;
        try {
          out = vnode.type(vnode.props || {});
        } finally {
          currentHookKey = prevKey;
          currentHookIndex = prevIdx;
        }
        return renderVNode(out, path + '/' + compName, inSvg);
      }

      const tag = String(vnode.type);
      const isSvg = inSvg || SVG_TAGS.has(tag);
      const el = isSvg
        ? document.createElementNS('http://www.w3.org/2000/svg', tag)
        : document.createElement(tag);

      const props = vnode.props || {};
      const ch = toArray(props.children);
      ch.forEach((child, i) => {
        el.appendChild(renderVNode(child, path + '/' + tag + i + (child?.key ? '#' + child.key : ''), isSvg));
      });

      for (const [k, v] of Object.entries(props)) {
        if (k === 'children' || k === 'key' || v === undefined || v === null) continue;
        if (k === 'ref' && typeof v === 'object') {
          v.current = el;
        } else if (k === 'className') {
          if (isSvg) el.setAttribute('class', v);
          else el.className = v;
        } else if (k === 'style' && typeof v === 'object') {
          Object.assign(el.style, v);
        } else if (k.startsWith('on') && typeof v === 'function') {
          const evt = k.slice(2).toLowerCase();
          el.addEventListener(evt === 'change' && (tag === 'input' || tag === 'textarea') ? 'input' : evt, v);
        } else if (k === 'value' && (tag === 'input' || tag === 'textarea' || tag === 'select')) {
          el.value = String(v);
        } else if (k === 'checked' && tag === 'input') {
          el.checked = Boolean(v);
        } else if (k === 'disabled') {
          if (v) el.setAttribute('disabled', '');
        } else if (k === ' required' || k === 'required') {
          if (v) el.setAttribute('required', '');
        } else if (k === 'draggable') {
          el.setAttribute('draggable', String(Boolean(v)));
        } else if (k !== 'autoFocus') {
          el.setAttribute(k, String(v));
        }
      }
      return el;
    }

    function createRoot(container) {
      let rootVNode = null;
      const doRender = () => {
        if (!rootVNode) return;
        isRendering = true;
        try {
          const active = document.activeElement; let fTag = null, fIdx = -1, fStart = null, fEnd = null; if (active && container.contains(active) && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT')) { fTag = active.tagName; fIdx = Array.from(container.querySelectorAll(fTag)).indexOf(active); fStart = active.selectionStart; fEnd = active.selectionEnd; } const dom = renderVNode(rootVNode, 'root', false); container.innerHTML = ''; container.appendChild(dom); if (fTag && fIdx >= 0) { const t = container.querySelectorAll(fTag)[fIdx]; if (t) { t.focus(); if (typeof fStart === 'number' && t.setSelectionRange) { try { t.setSelectionRange(fStart, fEnd); } catch {} } } }
        } finally {
          isRendering = false;
        }
        while (effectQueue.length > 0) {
          const fn = effectQueue.shift();
          try { fn(); } catch {}
        }
        if (pendingRender) {
          pendingRender = false;
          doRender();
        }
      };
      rootRenderFn = doRender;
      return {
        render(vnode) {
          rootVNode = vnode;
          doRender();
        }
      };
    }

    window.React = {
      createElement,
      Fragment: FRAGMENT,
      useState,
      useEffect,
      useMemo,
      useRef,
      Children: { toArray }
    };
    window.ReactDOM = { createRoot };
  })();
}

const {
  useState,
  useEffect,
  useMemo,
  useRef
} = React;
const createSvgIcon = paths => {
  const IconComp = ({
    className = 'w-4 h-4'
  }) => React.createElement("svg", {
    xmlns: "http://www.w3.org/2000/svg",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    className: className
  }, paths);
  return IconComp;
};
const LayoutDashboard = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("rect", {
  width: "7",
  height: "9",
  x: "3",
  y: "3",
  rx: "1"
}), React.createElement("rect", {
  width: "7",
  height: "5",
  x: "14",
  y: "3",
  rx: "1"
}), React.createElement("rect", {
  width: "7",
  height: "9",
  x: "14",
  y: "12",
  rx: "1"
}), React.createElement("rect", {
  width: "7",
  height: "5",
  x: "3",
  y: "16",
  rx: "1"
})));
const Users = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"
}), React.createElement("circle", {
  cx: "9",
  cy: "7",
  r: "4"
}), React.createElement("path", {
  d: "M22 21v-2a4 4 0 0 0-3-3.87"
}), React.createElement("path", {
  d: "M16 3.13a4 4 0 0 1 0 7.75"
})));
const UserPlus = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"
}), React.createElement("circle", {
  cx: "9",
  cy: "7",
  r: "4"
}), React.createElement("line", {
  x1: "19",
  x2: "19",
  y1: "8",
  y2: "14"
}), React.createElement("line", {
  x1: "22",
  x2: "16",
  y1: "11",
  y2: "11"
})));
const UserCheck = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"
}), React.createElement("circle", {
  cx: "9",
  cy: "7",
  r: "4"
}), React.createElement("polyline", {
  points: "16 11 18 13 22 9"
})));
const BookOpen = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"
}), React.createElement("path", {
  d: "M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"
})));
const Layers = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("polygon", {
  points: "12 2 2 7 12 12 22 7 12 2"
}), React.createElement("polyline", {
  points: "2 17 12 22 22 17"
}), React.createElement("polyline", {
  points: "2 12 12 17 22 12"
})));
const Calendar = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("rect", {
  width: "18",
  height: "18",
  x: "3",
  y: "4",
  rx: "2",
  ry: "2"
}), React.createElement("line", {
  x1: "16",
  x2: "16",
  y1: "2",
  y2: "6"
}), React.createElement("line", {
  x1: "8",
  x2: "8",
  y1: "2",
  y2: "6"
}), React.createElement("line", {
  x1: "3",
  x2: "21",
  y1: "10",
  y2: "10"
})));
const CheckSquare = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("polyline", {
  points: "9 11 12 14 22 4"
}), React.createElement("path", {
  d: "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"
})));
const FileText = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"
}), React.createElement("polyline", {
  points: "14 2 14 8 20 8"
}), React.createElement("line", {
  x1: "16",
  x2: "8",
  y1: "13",
  y2: "13"
}), React.createElement("line", {
  x1: "16",
  x2: "8",
  y1: "17",
  y2: "17"
})));
const Award = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("circle", {
  cx: "12",
  cy: "8",
  r: "6"
}), React.createElement("path", {
  d: "M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"
})));
const TrendingUp = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("polyline", {
  points: "22 7 13.5 15.5 8.5 10.5 2 17"
}), React.createElement("polyline", {
  points: "16 7 22 7 22 13"
})));
const DollarSign = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("line", {
  x1: "12",
  x2: "12",
  y1: "2",
  y2: "22"
}), React.createElement("path", {
  d: "M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"
})));
const Briefcase = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("rect", {
  width: "20",
  height: "14",
  x: "2",
  y: "7",
  rx: "2",
  ry: "2"
}), React.createElement("path", {
  d: "M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"
})));
const Bell = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"
}), React.createElement("path", {
  d: "M10.3 21a1.94 1.94 0 0 0 3.4 0"
})));
const Shield = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
})));
const Settings = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("circle", {
  cx: "12",
  cy: "12",
  r: "3"
}), React.createElement("path", {
  d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"
})));
const Search = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("circle", {
  cx: "11",
  cy: "11",
  r: "8"
}), React.createElement("line", {
  x1: "21",
  x2: "16.65",
  y1: "21",
  y2: "16.65"
})));
const Plus = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("line", {
  x1: "12",
  x2: "12",
  y1: "5",
  y2: "19"
}), React.createElement("line", {
  x1: "5",
  x2: "19",
  y1: "12",
  y2: "12"
})));
const Sun = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("circle", {
  cx: "12",
  cy: "12",
  r: "4"
}), React.createElement("path", {
  d: "M12 2v2"
}), React.createElement("path", {
  d: "M12 20v2"
}), React.createElement("path", {
  d: "m4.93 4.93 1.41 1.41"
}), React.createElement("path", {
  d: "m17.66 17.66 1.41 1.41"
}), React.createElement("path", {
  d: "M2 12h2"
}), React.createElement("path", {
  d: "M20 12h2"
}), React.createElement("path", {
  d: "m6.34 17.66-1.41 1.41"
}), React.createElement("path", {
  d: "m19.07 4.93-1.41 1.41"
})));
const Moon = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"
})));
const LogOut = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"
}), React.createElement("polyline", {
  points: "16 17 21 12 16 7"
}), React.createElement("line", {
  x1: "21",
  x2: "9",
  y1: "12",
  y2: "12"
})));
const ChevronLeft = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("polyline", {
  points: "15 18 9 12 15 6"
})));
const ChevronRight = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("polyline", {
  points: "9 18 15 12 9 6"
})));
const ChevronDown = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("polyline", {
  points: "6 9 12 15 18 9"
})));
const Menu = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("line", {
  x1: "4",
  x2: "20",
  y1: "12",
  y2: "12"
}), React.createElement("line", {
  x1: "4",
  x2: "20",
  y1: "6",
  y2: "6"
}), React.createElement("line", {
  x1: "4",
  x2: "20",
  y1: "18",
  y2: "18"
})));
const X = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("line", {
  x1: "18",
  x2: "6",
  y1: "6",
  y2: "18"
}), React.createElement("line", {
  x1: "6",
  x2: "18",
  y1: "6",
  y2: "18"
})));
const Download = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"
}), React.createElement("polyline", {
  points: "7 10 12 15 17 10"
}), React.createElement("line", {
  x1: "12",
  x2: "12",
  y1: "15",
  y2: "3"
})));
const Upload = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"
}), React.createElement("polyline", {
  points: "17 8 12 3 7 8"
}), React.createElement("line", {
  x1: "12",
  x2: "12",
  y1: "3",
  y2: "15"
})));
const Trash2 = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("polyline", {
  points: "3 6 5 6 21 6"
}), React.createElement("path", {
  d: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
}), React.createElement("line", {
  x1: "10",
  x2: "10",
  y1: "11",
  y2: "17"
}), React.createElement("line", {
  x1: "14",
  x2: "14",
  y1: "11",
  y2: "17"
})));
const Edit = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"
}), React.createElement("path", {
  d: "M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"
})));
const Eye = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"
}), React.createElement("circle", {
  cx: "12",
  cy: "12",
  r: "3"
})));
const AlertTriangle = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"
}), React.createElement("line", {
  x1: "12",
  x2: "12",
  y1: "9",
  y2: "13"
}), React.createElement("line", {
  x1: "12",
  x2: "12.01",
  y1: "17",
  y2: "17"
})));
const QrCode = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("rect", {
  width: "5",
  height: "5",
  x: "3",
  y: "3",
  rx: "1"
}), React.createElement("rect", {
  width: "5",
  height: "5",
  x: "16",
  y: "3",
  rx: "1"
}), React.createElement("rect", {
  width: "5",
  height: "5",
  x: "3",
  y: "16",
  rx: "1"
}), React.createElement("path", {
  d: "M21 16h-3a2 2 0 0 0-2 2v3"
}), React.createElement("path", {
  d: "M21 21v.01"
}), React.createElement("path", {
  d: "M12 7v3a2 2 0 0 1-2 2H7"
}), React.createElement("path", {
  d: "M3 12h.01"
}), React.createElement("path", {
  d: "M12 3h.01"
}), React.createElement("path", {
  d: "M12 16v.01"
}), React.createElement("path", {
  d: "M16 12h1"
}), React.createElement("path", {
  d: "M21 12v.01"
}), React.createElement("path", {
  d: "M12 21v-1"
})));
const Send = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("line", {
  x1: "22",
  x2: "11",
  y1: "2",
  y2: "13"
}), React.createElement("polygon", {
  points: "22 2 15 22 11 13 2 9 22 2"
})));
const Smartphone = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("rect", {
  width: "14",
  height: "20",
  x: "5",
  y: "2",
  rx: "2",
  ry: "2"
}), React.createElement("line", {
  x1: "12",
  x2: "12.01",
  y1: "18",
  y2: "18"
})));
const RefreshCw = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"
}), React.createElement("path", {
  d: "M21 3v5h-5"
}), React.createElement("path", {
  d: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"
}), React.createElement("path", {
  d: "M8 16H3v5"
})));
const ArrowUpRight = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("line", {
  x1: "7",
  x2: "17",
  y1: "17",
  y2: "7"
}), React.createElement("polyline", {
  points: "7 7 17 7 17 17"
})));
const GraduationCap = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M22 10v6M2 10l10-5 10 5-10 5z"
}), React.createElement("path", {
  d: "M6 12v5c3 3 9 3 12 0v-5"
})));
const Lock = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("rect", {
  width: "18",
  height: "11",
  x: "3",
  y: "11",
  rx: "2",
  ry: "2"
}), React.createElement("path", {
  d: "M7 11V7a5 5 0 0 1 10 0v4"
})));
const FileSpreadsheet = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"
}), React.createElement("polyline", {
  points: "14 2 14 8 20 8"
}), React.createElement("path", {
  d: "M8 13h2"
}), React.createElement("path", {
  d: "M8 17h2"
}), React.createElement("path", {
  d: "M14 13h2"
}), React.createElement("path", {
  d: "M14 17h2"
})));
const Printer = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("polyline", {
  points: "6 9 6 2 18 2 18 9"
}), React.createElement("path", {
  d: "M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"
}), React.createElement("rect", {
  width: "12",
  height: "8",
  x: "6",
  y: "14"
})));
const ExternalLink = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"
}), React.createElement("polyline", {
  points: "15 3 21 3 21 9"
}), React.createElement("line", {
  x1: "10",
  x2: "21",
  y1: "14",
  y2: "3"
})));
const CheckCircle2 = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("circle", {
  cx: "12",
  cy: "12",
  r: "10"
}), React.createElement("path", {
  d: "m9 12 2 2 4-4"
})));
const BarChart3 = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M3 3v18h18"
}), React.createElement("path", {
  d: "M18 17V9"
}), React.createElement("path", {
  d: "M13 17V5"
}), React.createElement("path", {
  d: "M8 17v-3"
})));
const FolderKanban = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"
}), React.createElement("path", {
  d: "M8 10v4"
}), React.createElement("path", {
  d: "M12 10v2"
}), React.createElement("path", {
  d: "M16 10v6"
})));
const Wallet = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M21 12V7H5a2 2 0 0 1 0-4h14v4"
}), React.createElement("path", {
  d: "M3 5v14a2 2 0 0 0 2 2h16v-5"
}), React.createElement("path", {
  d: "M18 12a2 2 0 0 0 0 4h4v-4Z"
})));
const Receipt = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"
}), React.createElement("path", {
  d: "M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"
}), React.createElement("path", {
  d: "M12 17.5v-11"
})));
const Camera = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("path", {
  d: "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"
}), React.createElement("circle", {
  cx: "12",
  cy: "13",
  r: "3"
})));
const Info = createSvgIcon(React.createElement(React.Fragment, null, React.createElement("circle", {
  cx: "12",
  cy: "12",
  r: "10"
}), React.createElement("line", {
  x1: "12",
  x2: "12",
  y1: "16",
  y2: "12"
}), React.createElement("line", {
  x1: "12",
  x2: "12.01",
  y1: "8",
  y2: "8"
})));
const ResponsiveContainer = ({
  children
}) => React.createElement("div", {
  className: "w-full h-full flex items-center justify-center overflow-hidden"
}, children);
const CartesianGrid = () => null;
const XAxis = () => null;
const YAxis = () => null;
const RechartsTooltip = () => null;
const Legend = () => null;
const Bar = () => null;
const Line = () => null;
const Area = () => null;
const Pie = () => null;
const Cell = () => null;
function extractChildConfigs(children) {
  const arr = React.Children.toArray(children);
  const series = [];
  let xKey = 'name';
  let isVertical = false;
  let pieConfig = null;
  arr.forEach(ch => {
    if (!ch || !ch.props) return;
    if (ch.type === XAxis && ch.props.dataKey) xKey = ch.props.dataKey;
    if (ch.type === YAxis && ch.props.dataKey && ch.props.type === 'category') {
      xKey = ch.props.dataKey;
      isVertical = true;
    }
    if (ch.type === Bar || ch.type === Line || ch.type === Area) {
      series.push({
        dataKey: ch.props.dataKey,
        color: ch.props.fill || ch.props.stroke || '#6366F1'
      });
    }
    if (ch.type === Pie) {
      const cells = React.Children.toArray(ch.props.children);
      const colors = cells.map(c => c?.props?.fill || '#6366F1');
      pieConfig = {
        data: ch.props.data || [],
        dataKey: ch.props.dataKey || 'value',
        nameKey: ch.props.nameKey || 'name',
        colors
      };
    }
  });
  return {
    series,
    xKey,
    isVertical,
    pieConfig
  };
}
const BarChart = ({
  data = [],
  layout,
  children
}) => {
  const {
    series,
    xKey,
    isVertical
  } = extractChildConfigs(children);
  const vertical = layout === 'vertical' || isVertical;
  const maxVal = Math.max(1, ...data.flatMap(d => series.map(s => Number(d[s.dataKey] || 0))));
  if (vertical) {
    return React.createElement("div", {
      className: "w-full h-full flex flex-col justify-between py-1 space-y-1.5 text-[11px]"
    }, data.map((row, idx) => {
      const val = Number(row[series[0]?.dataKey] || 0);
      const pct = Math.min(100, Math.round(val / maxVal * 100));
      return React.createElement("div", {
        key: idx,
        className: "flex items-center gap-2"
      }, React.createElement("div", {
        className: "w-28 truncate text-slate-600 dark:text-slate-300 font-medium"
      }, row[xKey]), React.createElement("div", {
        className: "flex-1 h-4 bg-slate-100 dark:bg-slate-700 rounded-md overflow-hidden"
      }, React.createElement("div", {
        className: "h-full rounded-md transition-all",
        style: {
          width: `${pct}%`,
          backgroundColor: series[0]?.color || '#4F46E5'
        }
      })), React.createElement("div", {
        className: "w-8 text-right font-bold text-slate-700 dark:text-slate-200"
      }, val));
    }));
  }
  return React.createElement("div", {
    className: "w-full h-full flex flex-col justify-between pt-2 pb-1"
  }, React.createElement("div", {
    className: "flex-1 flex items-end justify-around gap-3 border-b border-slate-200 dark:border-slate-700 pb-2 px-2"
  }, data.map((row, idx) => React.createElement("div", {
    key: idx,
    className: "flex-1 flex flex-col items-center h-full justify-end"
  }, React.createElement("div", {
    className: "flex items-end justify-center gap-1.5 w-full h-40"
  }, series.map((s, sIdx) => {
    const val = Number(row[s.dataKey] || 0);
    const hPct = Math.max(6, Math.round(val / maxVal * 100));
    return React.createElement("div", {
      key: sIdx,
      title: `${s.dataKey}: ${val.toLocaleString('ru-RU')}`,
      className: "w-5 sm:w-7 rounded-t-md transition-all hover:opacity-85",
      style: {
        height: `${hPct}%`,
        backgroundColor: s.color
      }
    });
  })), React.createElement("span", {
    className: "text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 font-medium"
  }, row[xKey])))), React.createElement("div", {
    className: "flex items-center justify-center gap-4 pt-2 text-xs"
  }, series.map((s, i) => React.createElement("div", {
    key: i,
    className: "flex items-center gap-1.5"
  }, React.createElement("span", {
    className: "w-3 h-3 rounded-xs inline-block",
    style: {
      backgroundColor: s.color
    }
  }), React.createElement("span", {
    className: "text-slate-600 dark:text-slate-300 font-medium"
  }, s.dataKey)))));
};
const LineChart = ({
  data = [],
  children
}) => {
  const {
    series,
    xKey
  } = extractChildConfigs(children);
  const maxVal = Math.max(1, ...data.flatMap(d => series.map(s => Number(d[s.dataKey] || 0))));
  const w = 440;
  const h = 165;
  const padX = 36;
  const padY = 20;
  return React.createElement("div", {
    className: "w-full h-full flex flex-col justify-between"
  }, React.createElement("svg", {
    viewBox: `0 0 ${w} ${h}`,
    className: "w-full h-44 overflow-visible"
  }, [0, 0.5, 1].map((t, i) => React.createElement("line", {
    key: i,
    x1: padX,
    x2: w - padX,
    y1: padY + t * (h - 2 * padY),
    y2: padY + t * (h - 2 * padY),
    stroke: "#94a3b8",
    strokeOpacity: "0.25",
    strokeDasharray: "3 3"
  })), series.map((s, sIdx) => {
    const pts = data.map((d, i) => {
      const x = padX + i / Math.max(1, data.length - 1) * (w - 2 * padX);
      const val = Number(d[s.dataKey] || 0);
      const y = h - padY - val / maxVal * (h - 2 * padY);
      return {
        x,
        y,
        val,
        label: d[xKey]
      };
    });
    const poly = pts.map(p => `${p.x},${p.y}`).join(' ');
    return React.createElement("g", {
      key: sIdx
    }, React.createElement("polyline", {
      fill: "none",
      stroke: s.color,
      strokeWidth: "3",
      points: poly
    }), pts.map((p, pIdx) => React.createElement("g", {
      key: pIdx
    }, React.createElement("circle", {
      cx: p.x,
      cy: p.y,
      r: "4.5",
      fill: s.color
    }), React.createElement("text", {
      x: p.x,
      y: p.y - 8,
      textAnchor: "middle",
      fontSize: "10",
      fill: "currentColor",
      className: "text-slate-600 dark:text-slate-300 font-bold"
    }, p.val))));
  }), data.map((d, i) => {
    const x = padX + i / Math.max(1, data.length - 1) * (w - 2 * padX);
    return React.createElement("text", {
      key: i,
      x: x,
      y: h - 2,
      textAnchor: "middle",
      fontSize: "10",
      fill: "#64748b"
    }, d[xKey]);
  })), React.createElement("div", {
    className: "flex items-center justify-center gap-4 text-xs"
  }, series.map((s, i) => React.createElement("div", {
    key: i,
    className: "flex items-center gap-1.5"
  }, React.createElement("span", {
    className: "w-3 h-3 rounded-full inline-block",
    style: {
      backgroundColor: s.color
    }
  }), React.createElement("span", {
    className: "text-slate-600 dark:text-slate-300 font-medium"
  }, s.dataKey)))));
};
const AreaChart = ({
  data = [],
  children
}) => React.createElement(LineChart, {
  data: data
}, children);
const PieChart = ({
  children
}) => {
  const {
    pieConfig
  } = extractChildConfigs(children);
  if (!pieConfig) return null;
  const total = Math.max(1, pieConfig.data.reduce((s, d) => s + Number(d[pieConfig.dataKey] || 0), 0));
  let acc = 0;
  return React.createElement("div", {
    className: "w-full h-full flex flex-col sm:flex-row items-center justify-around gap-4 px-2"
  }, React.createElement("svg", {
    viewBox: "0 0 42 42",
    className: "w-36 h-36 shrink-0"
  }, React.createElement("circle", {
    cx: "21",
    cy: "21",
    r: "15.915",
    fill: "transparent",
    stroke: "#e2e8f0",
    strokeWidth: "6"
  }), pieConfig.data.map((d, i) => {
    const val = Number(d[pieConfig.dataKey] || 0);
    const pct = val / total * 100;
    const dash = `${pct} ${100 - pct}`;
    const offset = 25 - acc;
    acc += pct;
    const color = d.color || pieConfig.colors[i % pieConfig.colors.length] || '#6366F1';
    return React.createElement("circle", {
      key: i,
      cx: "21",
      cy: "21",
      r: "15.915",
      fill: "transparent",
      stroke: color,
      strokeWidth: "6",
      strokeDasharray: dash,
      strokeDashoffset: offset
    });
  }), React.createElement("text", {
    x: "21",
    y: "22.5",
    textAnchor: "middle",
    fontSize: "6",
    fontWeight: "bold",
    fill: "currentColor"
  }, "Jami: ", total)), React.createElement("div", {
    className: "grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs"
  }, pieConfig.data.map((d, i) => {
    const color = d.color || pieConfig.colors[i % pieConfig.colors.length] || '#6366F1';
    return React.createElement("div", {
      key: i,
      className: "flex items-center gap-1.5"
    }, React.createElement("span", {
      className: "w-2.5 h-2.5 rounded-full shrink-0",
      style: {
        backgroundColor: color
      }
    }), React.createElement("span", {
      className: "text-slate-600 dark:text-slate-300 truncate"
    }, d[pieConfig.nameKey], ":"), React.createElement("strong", {
      className: "text-slate-900 dark:text-white"
    }, d[pieConfig.dataKey]));
  })));
};
const STORAGE_KEY = 'it_academy_crm_v1';
const SCHEMA_VERSION = '1.0.0';
function generateId(prefix = 'id') {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
    }
  } catch {}
  return `${prefix}_${Math.random().toString(36).substring(2, 10)}_${Date.now().toString(36).slice(-4)}`;
}
function createInitialSeedData() {
  const now = '29.11.2026 18:00';
  const creator = 'director';
  const courses = [{
    id: 'crs_1',
    name: 'Frontend Development',
    description: 'HTML5, CSS3, Tailwind, JavaScript, TypeScript va React asosida zamonaviy veb-ilovalar yaratish.',
    category: 'Dasturlash',
    durationMonths: 6,
    totalLessons: 72,
    monthlyPrice: 1200000,
    fullPrice: 7200000,
    lessonDurationMin: 120,
    maxCapacity: 15,
    level: 'Boshlang‘ich',
    teacherIds: ['emp_t1', 'emp_t2'],
    syllabus: ['HTML5 & Semantika', 'CSS3, Flexbox, Grid & Tailwind CSS', 'JavaScript ES6+ va DOM', 'TypeScript asoslari', 'React Hooks, Router va State Management', 'Real CRM/E-commerce Portfolio loyiha'],
    color: '#6366F1',
    iconName: 'Code',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }, {
    id: 'crs_2',
    name: 'Backend Development',
    description: 'Node.js, Express, NestJS, PostgreSQL, Redis va Docker yordamida yuqori yuklamali server dasturlash.',
    category: 'Dasturlash',
    durationMonths: 6,
    totalLessons: 72,
    monthlyPrice: 1300000,
    fullPrice: 7800000,
    lessonDurationMin: 120,
    maxCapacity: 15,
    level: 'O‘rta',
    teacherIds: ['emp_t2'],
    syllabus: ['Node.js va asinxron dasturlash', 'REST API va Express/NestJS', 'PostgreSQL va Prisma/TypeORM', 'Autentifikatsiya (JWT, OAuth2)', 'Microservices, Redis va Docker', 'CI/CD va Cloud Deploy'],
    color: '#10B981',
    iconName: 'Database',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }, {
    id: 'crs_3',
    name: 'Python Programming',
    description: 'Python dasturlash tili, OOP, Django/FastAPI фреймворклари va Telegram botlar yaratish.',
    category: 'Dasturlash',
    durationMonths: 5,
    totalLessons: 60,
    monthlyPrice: 1100000,
    fullPrice: 5500000,
    lessonDurationMin: 120,
    maxCapacity: 16,
    level: 'Boshlang‘ich',
    teacherIds: ['emp_t3'],
    syllabus: ['Python sintaksisi va ma’lumot turlari', 'Funksiyalar va OOP', 'Ma’lumotlar bazasi va SQL', 'Django & Django REST Framework', 'Aiogram 3 orqali Telegram Botlar', 'Yakuniy API loyiha himoyasi'],
    color: '#0EA5E9',
    iconName: 'Laptop',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }, {
    id: 'crs_4',
    name: 'Grafik dizayn',
    description: 'Adobe Photoshop, Illustrator, CorelDraw va brending/aydentika loyihalarini tayyorlash.',
    category: 'Dizayn',
    durationMonths: 4,
    totalLessons: 48,
    monthlyPrice: 1000000,
    fullPrice: 4000000,
    lessonDurationMin: 120,
    maxCapacity: 14,
    level: 'Boshlang‘ich',
    teacherIds: ['emp_t4'],
    syllabus: ['Kompozitsiya va ranglar nazariyasi', 'Adobe Photoshop Pro', 'Adobe Illustrator va vektor grafika', 'Tipografika va plakat dizayni', 'Brendbuk va logotip yaratish', 'Portfolio tayyorlash'],
    color: '#F59E0B',
    iconName: 'Sparkles',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }, {
    id: 'crs_5',
    name: 'Kompyuter savodxonligi',
    description: 'Windows, Microsoft Office (Word, Excel, PowerPoint), internet xavfsizligi va bulutli xizmatlar.',
    category: 'Savodxonlik',
    durationMonths: 2,
    totalLessons: 24,
    monthlyPrice: 650000,
    fullPrice: 1300000,
    lessonDurationMin: 90,
    maxCapacity: 18,
    level: 'Boshlang‘ich',
    teacherIds: ['emp_t5'],
    syllabus: ['Kompyuter arxitekturasi va Windows OS', 'Microsoft Word: rasmiy hujjatlar', 'Microsoft Excel: formulalar va jadvallar', 'PowerPoint: professional taqdimotlar', 'Google Workspace va bulutli vositalar'],
    color: '#14B8A6',
    iconName: 'BookOpen',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }, {
    id: 'crs_6',
    name: 'SMM va Digital Marketing',
    description: 'Ijtimoiy tarmoqlar marketingi, targeting, kontent strategiya va sotuv voronkalarini qurish.',
    category: 'Marketing',
    durationMonths: 3,
    totalLessons: 36,
    monthlyPrice: 1150000,
    fullPrice: 3450000,
    lessonDurationMin: 120,
    maxCapacity: 16,
    level: 'Boshlang‘ich',
    teacherIds: ['emp_t5'],
    syllabus: ['Marketing asoslari va auditoriya tahlili', 'Kontent-plan va kopirayting', 'Mobilografiya va Reels montaj', 'Meta Ads (Instagram/Facebook) Targeting', 'Telegram Ads va analitika'],
    color: '#EC4899',
    iconName: 'TrendingUp',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }, {
    id: 'crs_7',
    name: 'UI/UX Design',
    description: 'Figma, Design Systems, User Research, Wireframing va mobil/veb interfeyslarni loyihalash.',
    category: 'Dizayn',
    durationMonths: 4,
    totalLessons: 48,
    monthlyPrice: 1250000,
    fullPrice: 5000000,
    lessonDurationMin: 120,
    maxCapacity: 14,
    level: 'O‘rta',
    teacherIds: ['emp_t4'],
    syllabus: ['UX tadqiqot va CJM', 'Wireframing va prototiplash', 'Figma Auto-Layout, Components va Variables', 'Design System yaratish', 'Mobil ilova (iOS/Android) dizayni', 'Behance va Dribbble case study'],
    color: '#8B5CF6',
    iconName: 'Layers',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }, {
    id: 'crs_8',
    name: 'Sun’iy intellekt asoslari',
    description: 'Machine Learning, Data Science, Python kutubxonalari va LLM/Prompt Engineering amaliyoti.',
    category: 'Sun’iy intellekt',
    durationMonths: 5,
    totalLessons: 60,
    monthlyPrice: 1500000,
    fullPrice: 7500000,
    lessonDurationMin: 120,
    maxCapacity: 12,
    level: 'Professional',
    teacherIds: ['emp_t3', 'emp_t6'],
    syllabus: ['Matematik statistika va NumPy/Pandas', 'Data Visualization', 'Scikit-Learn va klassik ML algoritmlari', 'Neyron tarmoqlar va Deep Learning', 'LLM API integratsiyasi va RAG tizimlar'],
    color: '#EF4444',
    iconName: 'Activity',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }];
  const rooms = [{
    id: 'room_1',
    name: '101 — Frontend Lab',
    capacity: 16,
    computersCount: 16,
    createdAt: '01.08.2026',
    updatedAt: now,
    createdBy: creator,
    status: 'Band'
  }, {
    id: 'room_2',
    name: '102 — Backend & AI Lab',
    capacity: 15,
    computersCount: 15,
    createdAt: '01.08.2026',
    updatedAt: now,
    createdBy: creator,
    status: 'Band'
  }, {
    id: 'room_3',
    name: '201 — Design Studio',
    capacity: 14,
    computersCount: 14,
    createdAt: '01.08.2026',
    updatedAt: now,
    createdBy: creator,
    status: 'Bo‘sh'
  }, {
    id: 'room_4',
    name: '202 — Coworking & SMM',
    capacity: 18,
    computersCount: 18,
    createdAt: '01.08.2026',
    updatedAt: now,
    createdBy: creator,
    status: 'Bo‘sh'
  }];
  const employees = [{
    id: 'emp_dir',
    fullName: 'Sobirov Muhammad',
    position: 'Bosh direktor',
    role: 'director',
    phone: '+998 90 000 00 01',
    specialization: 'IT Boshqaruv va Arxitektura',
    hireDate: '10.01.2024',
    workSchedule: 'Du-Shan 09:00-18:00',
    courseIds: [],
    groupIds: [],
    salaryType: 'Belgilangan oylik',
    salaryAmount: 15000000,
    kpiScore: 98,
    createdAt: '10.01.2024',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }, {
    id: 'emp_adm1',
    fullName: 'Nilufar Qodirova',
    position: 'Katta administrator',
    role: 'admin',
    phone: '+998 90 000 00 02',
    specialization: 'Qabul va Mijozlar bilan ishlash',
    hireDate: '15.03.2024',
    workSchedule: 'Du-Shan 08:30-17:30',
    courseIds: [],
    groupIds: [],
    salaryType: 'Bonusli',
    salaryAmount: 5500000,
    kpiScore: 92,
    createdAt: '15.03.2024',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }, {
    id: 'emp_adm2',
    fullName: 'Sardor Rahimov',
    position: 'Sotuv va Moliya administratori',
    role: 'admin',
    phone: '+998 90 000 00 03',
    specialization: 'Lidlar konversiyasi va kassa',
    hireDate: '01.06.2024',
    workSchedule: 'Du-Shan 11:00-20:00',
    courseIds: [],
    groupIds: [],
    salaryType: 'Bonusli',
    salaryAmount: 5000000,
    kpiScore: 88,
    createdAt: '01.06.2024',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }, {
    id: 'emp_t1',
    fullName: 'Jasur Toshmatov',
    position: 'Senior Frontend Mentor',
    role: 'teacher',
    phone: '+998 90 000 01 01',
    specialization: 'React, TypeScript, Next.js',
    hireDate: '01.02.2024',
    workSchedule: 'Du-Chor-Ju 14:00-20:00',
    courseIds: ['crs_1'],
    groupIds: ['grp_1', 'grp_2'],
    salaryType: 'Foizli',
    salaryAmount: 40,
    kpiScore: 95,
    createdAt: '01.02.2024',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }, {
    id: 'emp_t2',
    fullName: 'Otabek Nurmatov',
    position: 'Full-Stack & Backend Mentor',
    role: 'teacher',
    phone: '+998 90 000 01 02',
    specialization: 'Node.js, NestJS, PostgreSQL, React',
    hireDate: '12.03.2024',
    workSchedule: 'Se-Pay-Shan 14:00-20:00',
    courseIds: ['crs_1', 'crs_2'],
    groupIds: ['grp_3', 'grp_4'],
    salaryType: 'Foizli',
    salaryAmount: 42,
    kpiScore: 91,
    createdAt: '12.03.2024',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }, {
    id: 'emp_t3',
    fullName: 'Bekzod Alimov',
    position: 'Python & AI Mentor',
    role: 'teacher',
    phone: '+998 90 000 01 03',
    specialization: 'Python, Django, FastAPI, ML',
    hireDate: '05.04.2024',
    workSchedule: 'Du-Chor-Ju 16:00-21:00',
    courseIds: ['crs_3', 'crs_8'],
    groupIds: ['grp_5', 'grp_10'],
    salaryType: 'Soatbay',
    salaryAmount: 250000,
    kpiScore: 94,
    createdAt: '05.04.2024',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }, {
    id: 'emp_t4',
    fullName: 'Madina Xolmatova',
    position: 'Art Director & UI/UX Mentor',
    role: 'teacher',
    phone: '+998 90 000 01 04',
    specialization: 'Figma, Adobe Suite, Design Systems',
    hireDate: '20.04.2024',
    workSchedule: 'Se-Pay-Shan 10:00-18:00',
    courseIds: ['crs_4', 'crs_7'],
    groupIds: ['grp_6', 'grp_9'],
    salaryType: 'Belgilangan oylik',
    salaryAmount: 8500000,
    kpiScore: 93,
    createdAt: '20.04.2024',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }, {
    id: 'emp_t5',
    fullName: 'Dilshod Yo‘ldoshev',
    position: 'Digital Marketing & Office Mentor',
    role: 'teacher',
    phone: '+998 90 000 01 05',
    specialization: 'SMM, Targeting, MS Office Excel',
    hireDate: '10.05.2024',
    workSchedule: 'Har kuni 09:00-16:00',
    courseIds: ['crs_5', 'crs_6'],
    groupIds: ['grp_7', 'grp_8'],
    salaryType: 'Bonusli',
    salaryAmount: 6500000,
    kpiScore: 89,
    createdAt: '10.05.2024',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }, {
    id: 'emp_t6',
    fullName: 'Rustam Irisov',
    position: 'Data Science & AI Architect',
    role: 'teacher',
    phone: '+998 90 000 01 06',
    specialization: 'Deep Learning, NLP, LLM Engineering',
    hireDate: '01.08.2024',
    workSchedule: 'Se-Pay-Shan 18:30-20:30',
    courseIds: ['crs_8'],
    groupIds: ['grp_10'],
    salaryType: 'Soatbay',
    salaryAmount: 300000,
    kpiScore: 96,
    createdAt: '01.08.2024',
    updatedAt: now,
    createdBy: creator,
    status: 'Faol'
  }];
  const teachers = employees.filter(e => e.role === 'teacher');
  const groups = [{
    id: 'grp_1',
    name: 'FE-101 (Frontend Pro)',
    courseId: 'crs_1',
    teacherId: 'emp_t1',
    studentIds: ['std_1', 'std_2', 'std_3', 'std_4', 'std_5'],
    maxCapacity: 15,
    startDate: '02.09.2026',
    endDate: '28.02.2027',
    days: 'Du-Chor-Ju',
    startTime: '14:00',
    endTime: '16:00',
    roomId: 'room_1',
    status: 'Faol',
    createdAt: '25.08.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'grp_2',
    name: 'FE-102 (React Bootcamp)',
    courseId: 'crs_1',
    teacherId: 'emp_t1',
    studentIds: ['std_6', 'std_7', 'std_8', 'std_9', 'std_10'],
    maxCapacity: 15,
    startDate: '01.10.2026',
    endDate: '30.03.2027',
    days: 'Du-Chor-Ju',
    startTime: '18:30',
    endTime: '20:30',
    roomId: 'room_1',
    status: 'Faol',
    createdAt: '20.09.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'grp_3',
    name: 'BE-201 (Node.js & NestJS)',
    courseId: 'crs_2',
    teacherId: 'emp_t2',
    studentIds: ['std_11', 'std_12', 'std_13', 'std_14'],
    maxCapacity: 15,
    startDate: '03.09.2026',
    endDate: '01.03.2027',
    days: 'Se-Pay-Shan',
    startTime: '16:00',
    endTime: '18:00',
    roomId: 'room_2',
    status: 'Faol',
    createdAt: '25.08.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'grp_4',
    name: 'BE-202 (Backend Microservices)',
    courseId: 'crs_2',
    teacherId: 'emp_t2',
    studentIds: ['std_15', 'std_16', 'std_17', 'std_18'],
    maxCapacity: 15,
    startDate: '15.10.2026',
    endDate: '15.04.2027',
    days: 'Se-Pay-Shan',
    startTime: '18:30',
    endTime: '20:30',
    roomId: 'room_2',
    status: 'Faol',
    createdAt: '05.10.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'grp_5',
    name: 'PY-301 (Python & Django)',
    courseId: 'crs_3',
    teacherId: 'emp_t3',
    studentIds: ['std_19', 'std_20', 'std_21', 'std_22', 'std_23'],
    maxCapacity: 16,
    startDate: '05.09.2026',
    endDate: '05.02.2027',
    days: 'Du-Chor-Ju',
    startTime: '16:00',
    endTime: '18:00',
    roomId: 'room_2',
    status: 'Faol',
    createdAt: '28.08.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'grp_6',
    name: 'GD-401 (Grafik Dizayn)',
    courseId: 'crs_4',
    teacherId: 'emp_t4',
    studentIds: ['std_24', 'std_25', 'std_26', 'std_27'],
    maxCapacity: 14,
    startDate: '10.09.2026',
    endDate: '10.01.2027',
    days: 'Se-Pay-Shan',
    startTime: '14:00',
    endTime: '16:00',
    roomId: 'room_3',
    status: 'Faol',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'grp_7',
    name: 'KS-501 (Ofis Dasturlari)',
    courseId: 'crs_5',
    teacherId: 'emp_t5',
    studentIds: ['std_28', 'std_29', 'std_30', 'std_31', 'std_32'],
    maxCapacity: 18,
    startDate: '01.09.2026',
    endDate: '01.11.2026',
    days: 'Du-Chor-Ju',
    startTime: '10:00',
    endTime: '11:30',
    roomId: 'room_4',
    status: 'Yakunlangan',
    createdAt: '20.08.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'grp_8',
    name: 'SMM-601 (Digital Marketing)',
    courseId: 'crs_6',
    teacherId: 'emp_t5',
    studentIds: ['std_33', 'std_34', 'std_35', 'std_36'],
    maxCapacity: 16,
    startDate: '01.10.2026',
    endDate: '30.12.2026',
    days: 'Se-Pay-Shan',
    startTime: '11:00',
    endTime: '13:00',
    roomId: 'room_4',
    status: 'Faol',
    createdAt: '22.09.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'grp_9',
    name: 'UX-701 (Figma Design System)',
    courseId: 'crs_7',
    teacherId: 'emp_t4',
    studentIds: ['std_37', 'std_38', 'std_39'],
    maxCapacity: 14,
    startDate: '12.10.2026',
    endDate: '12.02.2027',
    days: 'Se-Pay-Shan',
    startTime: '16:00',
    endTime: '18:00',
    roomId: 'room_3',
    status: 'Faol',
    createdAt: '01.10.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'grp_10',
    name: 'AI-801 (Machine Learning & LLM)',
    courseId: 'crs_8',
    teacherId: 'emp_t3',
    studentIds: ['std_40', 'std_41', 'std_42'],
    maxCapacity: 12,
    startDate: '01.11.2026',
    endDate: '01.04.2027',
    days: 'Du-Chor-Ju',
    startTime: '18:30',
    endTime: '20:30',
    roomId: 'room_2',
    status: 'Shakllanmoqda',
    createdAt: '20.10.2026',
    updatedAt: now,
    createdBy: creator
  }];
  const firstNames = ['Azizbek', 'Shohruh', 'Malika', 'Diyorbek', 'Sevara', 'Javohir', 'Zilola', 'Ulug‘bek', 'Shahzoda', 'Kamron', 'Mohira', 'Bobur', 'Guli', 'Sanjar', 'Rayhon', 'Temur', 'Durdona', 'Asadbek', 'Maftuna', 'Islom', 'Nargiza', 'Farrux', 'Lobar', 'Akmal', 'Xonzoda', 'Mirjalol', 'Nigora', 'Doniyor', 'Charos', 'Behruz', 'Mumtozbegim', 'Sherzod', 'Yulduz', 'Abduvali', 'Sitora', 'Jamshid', 'E’zoza', 'Humoyun', 'Munisa', 'Nodirbek', 'Feruza', 'Suhrob'];
  const lastNames = ['Karimov', 'Abdullayev', 'Rustamova', 'Ergashev', 'Tursunova', 'Mirzayev', 'Yusupova', 'Aliyev', 'Nazarova', 'Oripov', 'Umarova', 'Xasanov', 'Qosimova', 'Mamatov', 'Ismoilova', 'Sharipov', 'Saidova', 'Jalilov', 'To‘xtayeva', 'Xo‘jayev', 'Rasulova', 'Bozorov', 'Shodiyeva', 'Hamidov', 'Sultonova', 'Komilov', 'G‘aniyeva', 'Normatov', 'Zokirova', 'Jo‘rayev', 'Salimova', 'Xolikov', 'Odilova', 'Vohidov', 'Bahriddinova', 'Niyozov', 'Azimova', 'Sodiqov', 'Raxmatova', 'Valiyev', 'Haydarova', 'Toshpo‘latov'];
  const groupCourseMap = {
    grp_1: {
      courseId: 'crs_1',
      price: 1200000
    },
    grp_2: {
      courseId: 'crs_1',
      price: 1200000
    },
    grp_3: {
      courseId: 'crs_2',
      price: 1300000
    },
    grp_4: {
      courseId: 'crs_2',
      price: 1300000
    },
    grp_5: {
      courseId: 'crs_3',
      price: 1100000
    },
    grp_6: {
      courseId: 'crs_4',
      price: 1000000
    },
    grp_7: {
      courseId: 'crs_5',
      price: 650000
    },
    grp_8: {
      courseId: 'crs_6',
      price: 1150000
    },
    grp_9: {
      courseId: 'crs_7',
      price: 1250000
    },
    grp_10: {
      courseId: 'crs_8',
      price: 1500000
    }
  };
  const students = [];
  const enrollments = [];
  groups.forEach(grp => {
    grp.studentIds.forEach(stdId => {
      const idx = parseInt(stdId.replace('std_', ''), 10) - 1;
      const fn = firstNames[idx % firstNames.length];
      const ln = lastNames[idx % lastNames.length];
      const isFemale = ln.endsWith('va') || fn.endsWith('a');
      const discountVal = idx % 7 === 0 ? 10 : idx % 11 === 0 ? 150000 : 0;
      const discountType = idx % 11 === 0 ? 'fixed' : 'percent';
      const stStatus = grp.id === 'grp_7' ? 'Kursni tugatgan' : idx === 17 ? 'Vaqtincha to‘xtatgan' : idx === 35 ? 'Tark etgan' : 'Faol';
      const bDay = String(idx % 28 + 1).padStart(2, '0');
      const bMonth = String(idx % 12 + 1).padStart(2, '0');
      const bYear = 2002 + idx % 8;
      students.push({
        id: stdId,
        firstName: fn,
        lastName: ln,
        birthDate: idx === 0 ? '30.11.2004' : idx === 1 ? '01.12.2005' : `${bDay}.${bMonth}.${bYear}`,
        gender: isFemale ? 'Ayol' : 'Erkak',
        phone: `+998 90 ${String(100 + idx).padStart(3, '0')} ${String(10 + idx).padStart(2, '0')} ${String(20 + idx).padStart(2, '0')}`,
        parentPhone: `+998 93 ${String(200 + idx).padStart(3, '0')} ${String(30 + idx).padStart(2, '0')} ${String(10 + idx).padStart(2, '0')}`,
        telegram: `@${fn.toLowerCase().replace(/[^a-z]/g, '')}_${idx + 1}`,
        address: `Toshkent sh., ${['Yunusobod', 'Chilonzor', 'Mirzo Ulug‘bek', 'Shayxontohur', 'Yakkasaroy'][idx % 5]} tumani`,
        courseId: grp.courseId,
        groupId: grp.id,
        enrolledDate: grp.startDate,
        monthlyFee: groupCourseMap[grp.id].price,
        discountType,
        discountValue: discountVal,
        notes: idx === 0 ? 'Olimpiada g‘olibi, faol o‘quvchi (Demo student akkaunti).' : 'Vaqtida darslarga qatnashadi.',
        avatar: `${fn[0]}${ln[0]}`,
        status: stStatus,
        createdAt: grp.startDate,
        updatedAt: now,
        createdBy: 'emp_adm1'
      });
      enrollments.push({
        id: `enr_${idx + 1}`,
        studentId: stdId,
        courseId: grp.courseId,
        groupId: grp.id,
        joinedDate: grp.startDate,
        leftDate: grp.id === 'grp_7' ? '01.11.2026' : undefined,
        status: grp.id === 'grp_7' ? 'Yakunlangan' : 'Faol',
        createdAt: grp.startDate,
        updatedAt: now,
        createdBy: 'emp_adm1'
      });
    });
  });
  const leadStages = ['Yangi murojaat', 'Bog‘lanildi', 'Qiziqmoqda', 'Sinov darsi', 'To‘lov kutilmoqda', 'O‘quvchiga aylandi', 'Rad etildi'];
  const leadSources = ['Instagram', 'Telegram', 'Facebook', 'Google', 'Tavsiya', 'Telefon', 'Ofisga tashrif', 'Boshqa'];
  const leadNames = ['Sardorbek Valiyev', 'Zarina Mahmudova', 'Bekmurod Qobilov', 'Gulnoza Ahmadova', 'Otabek Sodiqov', 'Dilnoza Karimova', 'Jahongir Tursunov', 'Shahnoza Usmonova', 'Ravshan Aliyev', 'Kamola Nurullayeva', 'Dostonbek Xoliqov', 'Madinabonu Zokirova', 'Abbosbek Yoqubov', 'Sevinch Omonova', 'Biloliddin G‘ofurov', 'Nozima Shukurova', 'Shohjahon Rahmatov', 'Laylo Po‘latova', 'Muzaffar Sattorov', 'Zuhra Hamidova', 'Sanjarbek Erkinov', 'komila Toirova', 'Umidjon Berdiyev', 'Shoira Nazarova', 'Eldorbek Xasanov', 'Fotima Rustamova'];
  const leads = leadNames.map((name, i) => {
    const stg = leadStages[i % leadStages.length];
    const src = leadSources[i % leadSources.length];
    const crs = courses[i % courses.length];
    const day = String(i % 25 + 1).padStart(2, '0');
    return {
      id: `lead_${i + 1}`,
      fullName: name,
      phone: `+998 91 ${String(300 + i).padStart(3, '0')} ${String(15 + i).padStart(2, '0')} ${String(40 + i).padStart(2, '0')}`,
      telegram: `@lead_${name.split(' ')[0].toLowerCase()}_${i + 1}`,
      interestedCourseId: crs.id,
      source: src,
      assignedAdminId: i % 2 === 0 ? 'emp_adm1' : 'emp_adm2',
      inquiryDate: `${day}.11.2026`,
      nextFollowUpDate: `${String(Math.min(30, i % 25 + 4)).padStart(2, '0')}.11.2026`,
      notes: `${crs.name} kursi bo‘yicha kechki yoki kunduzgi guruh so‘radi.`,
      stage: stg,
      status: stg,
      history: [{
        id: `ln_${i}_1`,
        date: `${day}.11.2026 11:30`,
        author: 'Nilufar Qodirova',
        text: `${src} orqali murojaat qoldirdi.`,
        type: 'izoh'
      }, {
        id: `ln_${i}_2`,
        date: `${day}.11.2026 15:40`,
        author: 'Sardor Rahimov',
        text: 'Qo‘ng‘iroq qilindi, kurs dasturi Telegramdan yuborildi.',
        type: 'qo‘ng‘iroq'
      }],
      createdAt: `${day}.11.2026`,
      updatedAt: now,
      createdBy: 'emp_adm1'
    };
  });
  const schedules = [];
  const lessonDates = ['16.11.2026', '18.11.2026', '20.11.2026', '23.11.2026', '25.11.2026', '27.11.2026', '29.11.2026', '30.11.2026'];
  let schCounter = 1;
  groups.forEach((grp, gIdx) => {
    const datesForGroup = lessonDates;
    datesForGroup.forEach((dt, dIdx) => {
      const isPast = dt !== '29.11.2026' && dt !== '30.11.2026';
      schedules.push({
        id: `sch_${schCounter++}`,
        courseId: grp.courseId,
        groupId: grp.id,
        teacherId: grp.teacherId,
        roomId: grp.roomId,
        date: dt,
        dayOfWeek: grp.days,
        startTime: grp.startTime,
        endTime: grp.endTime,
        topic: `${dIdx + 12}-mavzu: Amaliy mashg‘ulot va loyiha arxitekturasi`,
        status: isPast ? 'O‘tildi' : 'Rejalashtirilgan',
        createdAt: '01.11.2026',
        updatedAt: now,
        createdBy: 'emp_adm1'
      });
    });
  });
  const attendance = [];
  let attCounter = 1;
  schedules.filter(s => s.status === 'O‘tildi').forEach(sch => {
    const grp = groups.find(g => g.id === sch.groupId);
    if (!grp) return;
    grp.studentIds.forEach((stdId, sIdx) => {
      const mod = (attCounter + sIdx) % 12;
      const attStatus = mod === 0 ? 'Kelmadi' : mod === 4 ? 'Kechikdi' : mod === 9 ? 'Sababli kelmadi' : 'Keldi';
      attendance.push({
        id: `att_${attCounter++}`,
        scheduleId: sch.id,
        groupId: grp.id,
        studentId: stdId,
        date: sch.date,
        status: attStatus,
        comment: attStatus === 'Kechikdi' ? '15 daqiqa kechikdi' : attStatus === 'Sababli kelmadi' ? 'Shifokor ko‘rigida' : '',
        markedVia: sIdx % 3 === 0 ? 'qr' : 'manual',
        createdAt: sch.date,
        updatedAt: now,
        createdBy: sch.teacherId
      });
    });
  });
  const invoices = [];
  const payments = [];
  let payCounter = 1;
  const methods = ['Naqd pul', 'Bank kartasi', 'Bank o‘tkazmasi', 'Click Demo', 'Payme Demo', 'Uzum Demo'];
  students.forEach((std, idx) => {
    const base = std.monthlyFee;
    const disc = std.discountType === 'percent' ? Math.round(base * std.discountValue / 100) : std.discountValue;
    const finalAmt = Math.max(0, base - disc);
    const octInvId = `inv_oct_${idx + 1}`;
    invoices.push({
      id: octInvId,
      studentId: std.id,
      courseId: std.courseId,
      groupId: std.groupId,
      period: '10.2026',
      baseAmount: base,
      discountAmount: disc,
      finalAmount: finalAmt,
      dueDate: '05.10.2026',
      notes: 'Oktabr oyi uchun kurs to‘lovi',
      status: 'Faol',
      createdAt: '01.10.2026',
      updatedAt: now,
      createdBy: 'emp_adm2'
    });
    if (idx < 34) {
      const mth = methods[idx % 3];
      payments.push({
        id: `pay_${payCounter}`,
        receiptNumber: `KV-2026-${String(payCounter).padStart(4, '0')}`,
        studentId: std.id,
        courseId: std.courseId,
        groupId: std.groupId,
        invoiceId: octInvId,
        amount: finalAmt,
        date: `${String(idx % 9 + 1).padStart(2, '0')}.10.2026`,
        period: '10.2026',
        method: mth,
        receivedBy: 'Sardor Rahimov',
        notes: 'Oktabr oyi to‘liq to‘lov',
        status: 'Tasdiqlangan',
        isDemo: false,
        createdAt: '05.10.2026',
        updatedAt: now,
        createdBy: 'emp_adm2'
      });
      payCounter++;
    }
    const novInvId = `inv_nov_${idx + 1}`;
    invoices.push({
      id: novInvId,
      studentId: std.id,
      courseId: std.courseId,
      groupId: std.groupId,
      period: '11.2026',
      baseAmount: base,
      discountAmount: disc,
      finalAmount: finalAmt,
      dueDate: '05.11.2026',
      notes: 'Noyabr oyi uchun kurs to‘lovi',
      status: 'Faol',
      createdAt: '01.11.2026',
      updatedAt: now,
      createdBy: 'emp_adm2'
    });
    if (idx < 30) {
      const mth = methods[idx % methods.length];
      const isDemoMethod = mth.includes('Demo');
      payments.push({
        id: `pay_${payCounter}`,
        receiptNumber: `KV-2026-${String(payCounter).padStart(4, '0')}`,
        studentId: std.id,
        courseId: std.courseId,
        groupId: std.groupId,
        invoiceId: novInvId,
        amount: idx === 2 ? finalAmt + 100000 : finalAmt,
        date: `${String(idx % 12 + 1).padStart(2, '0')}.11.2026`,
        period: '11.2026',
        method: mth,
        receivedBy: isDemoMethod ? 'Onlayn Demo Shlyuz' : 'Nilufar Qodirova',
        notes: isDemoMethod ? 'Demo onlayn to‘lov' : 'Noyabr oyi uchun to‘lov',
        status: 'Tasdiqlangan',
        isDemo: isDemoMethod,
        createdAt: '05.11.2026',
        updatedAt: now,
        createdBy: 'emp_adm1'
      });
      payCounter++;
    } else if (idx < 36) {
      const partAmt = Math.round(finalAmt / 2);
      payments.push({
        id: `pay_${payCounter}`,
        receiptNumber: `KV-2026-${String(payCounter).padStart(4, '0')}`,
        studentId: std.id,
        courseId: std.courseId,
        groupId: std.groupId,
        invoiceId: novInvId,
        amount: partAmt,
        date: `${String(idx % 15 + 2).padStart(2, '0')}.11.2026`,
        period: '11.2026',
        method: 'Naqd pul',
        receivedBy: 'Sardor Rahimov',
        notes: 'Noyabr oyi 1-qism (qisman) to‘lov',
        status: 'Tasdiqlangan',
        isDemo: false,
        createdAt: '10.11.2026',
        updatedAt: now,
        createdBy: 'emp_adm2'
      });
      payCounter++;
    }
  });
  const expensesData = [{
    title: 'O‘quv markazi binosi ijarasi (Oktabr)',
    cat: 'Ijara',
    amt: 12000000,
    dt: '05.10.2026',
    per: '10.2026'
  }, {
    title: 'Optik tolali yuqori tezlikdagi Internet',
    cat: 'Internet',
    amt: 1200000,
    dt: '08.10.2026',
    per: '10.2026'
  }, {
    title: 'Instagram va Telegram Target reklama',
    cat: 'Reklama',
    amt: 4500000,
    dt: '12.10.2026',
    per: '10.2026'
  }, {
    title: 'Elektr energiyasi va suv to‘lovi',
    cat: 'Kommunal to‘lovlar',
    amt: 1850000,
    dt: '18.10.2026',
    per: '10.2026'
  }, {
    title: '101-xona uchun yangi 27" monitorlar (2 dona)',
    cat: 'Jihozlar',
    amt: 5400000,
    dt: '22.10.2026',
    per: '10.2026'
  }, {
    title: 'Yagona soliq to‘lovi (Oktabr)',
    cat: 'Soliq',
    amt: 2800000,
    dt: '25.10.2026',
    per: '10.2026'
  }, {
    title: 'Oktabr oyi maoshlar fondi to‘lovi',
    cat: 'Xodimlar maoshi',
    amt: 18500000,
    dt: '30.10.2026',
    per: '10.2026'
  }, {
    title: 'Ofis kantselyariya va kofe-breyk',
    cat: 'Boshqa',
    amt: 950000,
    dt: '31.10.2026',
    per: '10.2026'
  }, {
    title: 'O‘quv markazi binosi ijarasi (Noyabr)',
    cat: 'Ijara',
    amt: 6500000,
    dt: '05.11.2026',
    per: '11.2026'
  }, {
    title: 'Optik tolali Internet (Noyabr)',
    cat: 'Internet',
    amt: 1200000,
    dt: '07.11.2026',
    per: '11.2026'
  }, {
    title: 'Meta Ads & Google Ads kampaniyasi',
    cat: 'Reklama',
    amt: 5200000,
    dt: '10.11.2026',
    per: '11.2026'
  }, {
    title: 'Isitish tizimi va elektr energiyasi',
    cat: 'Kommunal to‘lovlar',
    amt: 2100000,
    dt: '15.11.2026',
    per: '11.2026'
  }, {
    title: 'Proyektor va HDMI kabellar yangilash',
    cat: 'Jihozlar',
    amt: 3100000,
    dt: '18.11.2026',
    per: '11.2026'
  }, {
    title: 'Soliq va majburiy ajratmalar (Noyabr)',
    cat: 'Soliq',
    amt: 2950000,
    dt: '22.11.2026',
    per: '11.2026'
  }, {
    title: 'Noyabr oyi avans maosh to‘lovlari',
    cat: 'Xodimlar maoshi',
    amt: 4500000,
    dt: '25.11.2026',
    per: '11.2026'
  }, {
    title: 'Sertifikat blankalari va bosmaxona xizmati',
    cat: 'Boshqa',
    amt: 1100000,
    dt: '27.11.2026',
    per: '11.2026'
  }];
  const expenses = expensesData.map((e, i) => ({
    id: `exp_${i + 1}`,
    title: e.title,
    category: e.cat,
    amount: e.amt,
    date: e.dt,
    period: e.per,
    approvedBy: 'Sobirov Muhammad',
    notes: `${e.cat} bo‘yicha tasdiqlangan xarajat`,
    status: 'Tasdiqlangan',
    createdAt: e.dt,
    updatedAt: now,
    createdBy: creator
  }));
  const salaries = employees.slice(1).map((emp, idx) => ({
    id: `sal_${idx + 1}`,
    employeeId: emp.id,
    period: '11.2026',
    baseCalculated: emp.salaryType === 'Belgilangan oylik' || emp.salaryType === 'Bonusli' ? emp.salaryAmount : emp.salaryType === 'Soatbay' ? emp.salaryAmount * 24 : 5800000,
    bonusAmount: emp.kpiScore >= 90 ? 750000 : 350000,
    totalAmount: (emp.salaryType === 'Belgilangan oylik' || emp.salaryType === 'Bonusli' ? emp.salaryAmount : emp.salaryType === 'Soatbay' ? emp.salaryAmount * 24 : 5800000) + (emp.kpiScore >= 90 ? 750000 : 350000),
    paidDate: idx < 4 ? '25.11.2026' : '',
    status: idx < 4 ? 'To‘langan' : 'Hisoblangan',
    notes: `${emp.salaryType} stavka asosida hisoblandi`,
    createdAt: '25.11.2026',
    updatedAt: now,
    createdBy: creator
  }));
  const homework = [];
  const submissions = [];
  let hwCounter = 1;
  let subCounter = 1;
  groups.forEach(grp => {
    for (let h = 1; h <= 2; h++) {
      const hwId = `hw_${hwCounter}`;
      homework.push({
        id: hwId,
        groupId: grp.id,
        courseId: grp.courseId,
        teacherId: grp.teacherId,
        title: `${h}-amaliy topshiriq: ${grp.name} modul loyihasi`,
        description: `Darsda o‘tilgan arxitektura qoidalari asosida modulni yarating, kodni GitHub repozitoriyga joylang va havolani yuboring.`,
        startDate: h === 1 ? '10.11.2026' : '20.11.2026',
        dueDate: h === 1 ? '17.11.2026' : '28.11.2026',
        maxScore: 100,
        resourceLink: 'https://github.com/it-academy-uz/course-materials',
        status: 'Faol',
        createdAt: '10.11.2026',
        updatedAt: now,
        createdBy: grp.teacherId
      });
      grp.studentIds.slice(0, 3).forEach((stdId, sIdx) => {
        const isGraded = h === 1 || sIdx === 0;
        const scoreVal = isGraded ? Math.min(100, 74 + (hwCounter * 5 + sIdx * 7) % 25) : null;
        submissions.push({
          id: `sub_${subCounter++}`,
          homeworkId: hwId,
          studentId: stdId,
          groupId: grp.id,
          submittedAt: h === 1 ? '16.11.2026 21:15' : '27.11.2026 19:40',
          textAnswer: 'Barcha komponentlar va validatsiya talab bo‘yicha bajarildi.',
          codeAnswer: `function calculateScore(items: number[]): number {\n  return items.reduce((a, b) => a + b, 0);\n}`,
          projectUrl: `https://github.com/student-${stdId}/homework-${hwCounter}`,
          score: scoreVal,
          teacherComment: isGraded ? 'Kod toza va modulli yozilgan, ajoyib natija!' : '',
          status: isGraded ? 'Baholangan' : 'Topshirilgan',
          createdAt: '16.11.2026',
          updatedAt: now,
          createdBy: stdId
        });
      });
      hwCounter++;
    }
  });
  const examTypes = ['Oraliq nazorat', 'Yakuniy imtihon', 'Amaliy topshiriq', 'Test', 'Loyiha himoyasi'];
  const exams = [];
  const examResults = [];
  let exResCounter = 1;
  groups.forEach((grp, gIdx) => {
    const exId = `ex_${gIdx + 1}`;
    const eType = grp.id === 'grp_7' ? 'Yakuniy imtihon' : examTypes[gIdx % examTypes.length];
    exams.push({
      id: exId,
      name: `${grp.name} — ${eType}`,
      type: eType,
      courseId: grp.courseId,
      groupId: grp.id,
      teacherId: grp.teacherId,
      date: '24.11.2026',
      maxScore: 100,
      passingScore: 60,
      description: `${grp.name} guruhi o‘quvchilari uchun bilim va amaliy ko‘nikmalarni tekshirish sinovi.`,
      status: 'Yakunlangan',
      createdAt: '15.11.2026',
      updatedAt: now,
      createdBy: grp.teacherId
    });
    grp.studentIds.forEach((stdId, sIdx) => {
      const sc = Math.min(99, 62 + (gIdx * 7 + sIdx * 9) % 36);
      examResults.push({
        id: `exr_${exResCounter++}`,
        examId: exId,
        studentId: stdId,
        groupId: grp.id,
        score: sc,
        percentage: sc,
        passed: sc >= 60,
        comment: sc >= 85 ? 'A’lo darajada himoya qildi' : 'Yaxshi natija, amaliyotni davom ettiring',
        status: sc >= 60 ? 'O‘tdi' : 'O‘tmadi',
        createdAt: '24.11.2026',
        updatedAt: now,
        createdBy: grp.teacherId
      });
    });
  });
  const templates = ['Classic', 'Modern IT', 'Premium'];
  const certificates = ['std_28', 'std_29', 'std_30', 'std_31', 'std_32'].map((stdId, idx) => ({
    id: `cert_${idx + 1}`,
    certificateNumber: `ITA-2026-00${idx + 1}`,
    studentId: stdId,
    courseId: 'crs_5',
    groupId: 'grp_7',
    issueDate: '05.11.2026',
    finalScore: 84 + idx * 3,
    attendancePercent: 92 + idx,
    template: templates[idx % templates.length],
    qrPayload: `LOCAL-VERIFY:ITA-2026-00${idx + 1}|STD:${stdId}|CRS:crs_5`,
    isDirectorOverride: false,
    status: 'Faol',
    createdAt: '05.11.2026',
    updatedAt: now,
    createdBy: creator
  }));
  const taskTitles = [{
    title: 'Noyabr oyi qarzdor o‘quvchilariga qo‘ng‘iroq qilish',
    desc: 'Muddati o‘tgan hisoblar bo‘yicha eslatma yuborish',
    emp: 'emp_adm1',
    pr: 'Shoshilinch',
    stg: 'Bajarilmoqda',
    dl: '28.11.2026'
  }, {
    title: 'Yangi Instagram lidlarini guruhlarga taqsimlash',
    desc: 'Sinov darsiga yozilgan 12 nafar lidni tasdiqlash',
    emp: 'emp_adm2',
    pr: 'Yuqori',
    stg: 'Yangi',
    dl: '30.11.2026'
  }, {
    title: 'FE-101 guruhi oraliq imtihon natijalarini tahlil qilish',
    desc: 'Past ball olgan o‘quvchilar uchun qo‘shimcha dars belgilash',
    emp: 'emp_t1',
    pr: 'O‘rtacha',
    stg: 'Tekshirilmoqda',
    dl: '29.11.2026'
  }, {
    title: 'BE-201 Docker va PostgreSQL laboratoriya muhitini sozlash',
    desc: '102-xona kompyuterlariga Docker Desktop o‘rnatish',
    emp: 'emp_t2',
    pr: 'Yuqori',
    stg: 'Bajarildi',
    dl: '25.11.2026'
  }, {
    title: 'Python va AI kursi uchun yangi o‘quv dasturi',
    desc: 'LLM va RAG bo‘limini dasturga kiritish',
    emp: 'emp_t3',
    pr: 'O‘rtacha',
    stg: 'Bajarildi',
    dl: '22.11.2026'
  }, {
    title: 'UI/UX dizayn ko‘rgazmasi uchun taqdimot tayyorlash',
    desc: 'O‘quvchilarning Behance loyihalarini saralash',
    emp: 'emp_t4',
    pr: 'Past',
    stg: 'Bajarilmoqda',
    dl: '02.12.2026'
  }, {
    title: 'Dekabr oyi reklama byudjeti smetasini tayyorlash',
    desc: 'Telegram Ads va Instagram Target rejasi',
    emp: 'emp_t5',
    pr: 'Yuqori',
    stg: 'Yangi',
    dl: '27.11.2026'
  }, {
    title: 'KS-501 bitiruvchilariga sertifikatlarni topshirish',
    desc: '5 nafar bitiruvchi uchun tantanali topshirish',
    emp: 'emp_adm1',
    pr: 'O‘rtacha',
    stg: 'Bajarildi',
    dl: '10.11.2026'
  }, {
    title: 'AI-801 guruhiga qabulni yakunlash',
    desc: 'Qolgan bo‘sh joylarga lidlarni biriktirish',
    emp: 'emp_adm2',
    pr: 'Shoshilinch',
    stg: 'Bajarilmoqda',
    dl: '26.11.2026'
  }, {
    title: '101-xona proyektor linzasini tozalash va tekshirish',
    desc: 'Texnik ko‘rikdan o‘tkazish',
    emp: 'emp_adm1',
    pr: 'Past',
    stg: 'Bajarildi',
    dl: '20.11.2026'
  }, {
    title: 'FE-102 React Hooks uyga vazifalarini tekshirish',
    desc: 'GitHub linklarini ko‘rib chiqib ball qo‘yish',
    emp: 'emp_t1',
    pr: 'Yuqori',
    stg: 'Bajarilmoqda',
    dl: '30.11.2026'
  }, {
    title: 'SMM-601 guruhi uchun amaliy targeting darsi',
    desc: 'Demo reklama kabinetida mashg‘ulot',
    emp: 'emp_t5',
    pr: 'O‘rtacha',
    stg: 'Tekshirilmoqda',
    dl: '29.11.2026'
  }, {
    title: 'Noyabr oyi moliyaviy hisobotini direktorga taqdim etish',
    desc: 'Tushum, xarajat va qarzdorlik svodkasi',
    emp: 'emp_adm2',
    pr: 'Shoshilinch',
    stg: 'Tekshirilmoqda',
    dl: '30.11.2026'
  }, {
    title: 'AI-801 guruhi uchun GPU server sozlamalari',
    desc: 'Google Colab va lokal Jupyter muhiti',
    emp: 'emp_t6',
    pr: 'O‘rtacha',
    stg: 'Yangi',
    dl: '03.12.2026'
  }, {
    title: 'Yangi o‘quv yili uchun chegirma aksiyasini ishlab chiqish',
    desc: 'Do‘stini olib kelgan o‘quvchiga 15% chegirma',
    emp: 'emp_adm1',
    pr: 'O‘rtacha',
    stg: 'Yangi',
    dl: '05.12.2026'
  }];
  const tasks = taskTitles.map((t, i) => ({
    id: `tsk_${i + 1}`,
    title: t.title,
    description: t.desc,
    assigneeId: t.emp,
    creatorId: 'emp_dir',
    startDate: '15.11.2026',
    deadline: t.dl,
    priority: t.pr,
    stage: t.stg,
    status: t.stg,
    comments: [{
      id: `tc_${i}_1`,
      author: 'Sobirov Muhammad',
      date: '15.11.2026 10:00',
      text: 'Muddatida sifatli bajarilishini nazorat qiling.'
    }],
    createdAt: '15.11.2026',
    updatedAt: now,
    createdBy: creator
  }));
  const kpiRecords = [{
    id: 'kpi_1',
    employeeId: 'emp_adm1',
    period: '11.2026',
    metricName: 'Lidlar bilan bog‘lanish foizi',
    targetValue: 95,
    actualValue: 94,
    weight: 25,
    suggestedBonus: 300000,
    approvedBonus: 300000,
    isBonusApproved: true,
    directorComment: 'Murojaatlarga tezkor javob berilgan.',
    status: 'Tasdiqlangan',
    createdAt: '25.11.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'kpi_2',
    employeeId: 'emp_adm1',
    period: '11.2026',
    metricName: 'Sotuv konversiyasi (%)',
    targetValue: 40,
    actualValue: 42,
    weight: 35,
    suggestedBonus: 450000,
    approvedBonus: 450000,
    isBonusApproved: true,
    directorComment: 'Reja ortig‘i bilan bajarildi.',
    status: 'Tasdiqlangan',
    createdAt: '25.11.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'kpi_3',
    employeeId: 'emp_adm2',
    period: '11.2026',
    metricName: 'To‘lov yig‘ish ko‘rsatkichi (%)',
    targetValue: 90,
    actualValue: 82,
    weight: 40,
    suggestedBonus: 350000,
    approvedBonus: 0,
    isBonusApproved: false,
    directorComment: 'Qarzdorlikni kamaytirish bo‘yicha ishni kuchaytirish zarur.',
    status: 'Kutilmoqda',
    createdAt: '25.11.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'kpi_4',
    employeeId: 'emp_t1',
    period: '11.2026',
    metricName: 'Guruh davomati va vazifalar tekshiruvi (%)',
    targetValue: 90,
    actualValue: 95,
    weight: 50,
    suggestedBonus: 800000,
    approvedBonus: 800000,
    isBonusApproved: true,
    directorComment: 'FE-101 va FE-102 guruhlarida yuqori sifat.',
    status: 'Tasdiqlangan',
    createdAt: '25.11.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'kpi_5',
    employeeId: 'emp_t2',
    period: '11.2026',
    metricName: 'O‘quvchilar imtihon natijalari (%)',
    targetValue: 80,
    actualValue: 86,
    weight: 50,
    suggestedBonus: 650000,
    approvedBonus: 0,
    isBonusApproved: false,
    directorComment: 'Tasdiqlash kutilmoqda.',
    status: 'Kutilmoqda',
    createdAt: '25.11.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'kpi_6',
    employeeId: 'emp_t3',
    period: '11.2026',
    metricName: 'O‘tilgan darslar va amaliy loyihalar (%)',
    targetValue: 100,
    actualValue: 96,
    weight: 50,
    suggestedBonus: 700000,
    approvedBonus: 700000,
    isBonusApproved: true,
    directorComment: 'Python guruhi natijalari a’lo.',
    status: 'Tasdiqlangan',
    createdAt: '25.11.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'kpi_7',
    employeeId: 'emp_t4',
    period: '11.2026',
    metricName: 'Portfolio va dizayn himoyasi (%)',
    targetValue: 85,
    actualValue: 91,
    weight: 50,
    suggestedBonus: 600000,
    approvedBonus: 600000,
    isBonusApproved: true,
    directorComment: 'Dizayn studiyasi faol.',
    status: 'Tasdiqlangan',
    createdAt: '25.11.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'kpi_8',
    employeeId: 'emp_t5',
    period: '11.2026',
    metricName: 'Guruhni yakunlash ko‘rsatkichi (%)',
    targetValue: 85,
    actualValue: 90,
    weight: 50,
    suggestedBonus: 500000,
    approvedBonus: 0,
    isBonusApproved: false,
    directorComment: 'KS-501 muvaffaqiyatli tugatildi.',
    status: 'Kutilmoqda',
    createdAt: '25.11.2026',
    updatedAt: now,
    createdBy: creator
  }];
  const messageTemplates = [{
    id: 'tpl_1',
    channel: 'telegram',
    type: 'To‘lov eslatmasi',
    title: 'Oylik to‘lov eslatmasi (Telegram)',
    content: 'Assalomu alaykum, hurmatli {student_name}! {academy_name} markazidagi "{course_name}" ({group_name}) kursingiz uchun {due_date} sanasigacha {payment_amount} so‘m to‘lovni amalga oshirishingizni so‘raymiz.',
    status: 'Faol',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'tpl_2',
    channel: 'telegram',
    type: 'Qarzdorlik eslatmasi',
    title: 'Qarzdorlik bo‘yicha ogohlantirish (Telegram)',
    content: 'Hurmatli {student_name}, sizning "{course_name}" ({group_name}) kursingiz bo‘yicha joriy qarzdorligingiz {debt_amount} so‘mni tashkil etadi. Iltimos, to‘lovni o‘z vaqtida amalga oshiring. — {academy_name}',
    status: 'Faol',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'tpl_3',
    channel: 'telegram',
    type: 'Dars eslatmasi',
    title: 'Bugungi dars eslatmasi (Telegram)',
    content: 'Salom {student_name}! Bugun soat {lesson_time} da "{course_name}" ({group_name}) guruhida navbatdagi amaliy darsimiz bo‘lib o‘tadi. Kechikmasdan kelishingizni kutamiz! — {academy_name}',
    status: 'Faol',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'tpl_4',
    channel: 'telegram',
    type: 'Tabriklash',
    title: 'Tug‘ilgan kun tabrigi (Telegram)',
    content: 'Hurmatli {student_name}! Sizni bugungi tug‘ilgan kuningiz bilan {academy_name} jamoasi nomidan samimiy muborakbod etamiz! IT sohasida ulkan zafarlar tilaymiz!',
    status: 'Faol',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'tpl_5',
    channel: 'telegram',
    type: 'Sertifikat xabari',
    title: 'Sertifikat tayyorligi xabari (Telegram)',
    content: 'Tabriklaymiz, {student_name}! Siz {academy_name} markazida "{course_name}" kursini muvaffaqiyatli tamomlab, maxsus sertifikatga ega bo‘ldingiz!',
    status: 'Faol',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'tpl_6',
    channel: 'sms',
    type: 'Qarzdorlik eslatmasi',
    title: 'Qisqa SMS qarzdorlik eslatmasi',
    content: '{academy_name}: Hurmatli {student_name}, {course_name} kursi bo‘yicha qarzdorlik {debt_amount} so‘m. Muddat: {due_date}.',
    status: 'Faol',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'tpl_7',
    channel: 'sms',
    type: 'To‘lov eslatmasi',
    title: 'Qisqa SMS to‘lov eslatmasi',
    content: '{academy_name}: {student_name}, {group_name} guruhi uchun {payment_amount} so‘m oylik to‘lov muddati {due_date} sanasida.',
    status: 'Faol',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator
  }, {
    id: 'tpl_8',
    channel: 'sms',
    type: 'Dars eslatmasi',
    title: 'Qisqa SMS dars eslatmasi',
    content: '{academy_name}: {student_name}, bugun soat {lesson_time} da {group_name} guruhida darsingiz bor.',
    status: 'Faol',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: creator
  }];
  const messageLogs = [{
    id: 'mlog_1',
    channel: 'telegram',
    recipientName: 'Mirjalol Komilov',
    recipientContact: '@mirjalol_26',
    templateType: 'Qarzdorlik eslatmasi',
    content: 'Hurmatli Mirjalol Komilov, sizning "Grafik dizayn" (GD-401) kursingiz bo‘yicha joriy qarzdorligingiz 500 000 so‘mni tashkil etadi.',
    sentAt: '28.11.2026 14:20',
    deliveryMode: 'Demo rejim (Lokal)',
    status: 'Demo yuborildi',
    createdAt: '28.11.2026',
    updatedAt: now,
    createdBy: 'emp_adm1'
  }, {
    id: 'mlog_2',
    channel: 'sms',
    recipientName: 'Sherzod Xolikov',
    recipientContact: '+998 90 131 41 51',
    templateType: 'Qarzdorlik eslatmasi',
    content: 'IT Academy CRM: Hurmatli Sherzod Xolikov, SMM va Digital Marketing kursi bo‘yicha qarzdorlik 1 150 000 so‘m.',
    sentAt: '28.11.2026 16:05',
    deliveryMode: 'Demo rejim (Lokal)',
    status: 'Demo yuborildi',
    createdAt: '28.11.2026',
    updatedAt: now,
    createdBy: 'emp_adm2'
  }];
  const notifications = [{
    id: 'ntf_1',
    type: 'Qarzdorlik mavjud',
    title: 'Noyabr oyi bo‘yicha qarzdorliklar',
    message: '12 nafar o‘quvchida noyabr oyi hisobi bo‘yicha to‘lanmagan qarzdorlik mavjud.',
    isRead: false,
    targetModule: 'finance',
    targetRole: 'all',
    dedupKey: 'debt_nov_2026',
    status: 'Faol',
    createdAt: '29.11.2026 09:00',
    updatedAt: now,
    createdBy: 'system'
  }, {
    id: 'ntf_2',
    type: 'Bugun dars bor',
    title: 'Bugungi darslar jadvali',
    message: 'Bugun 4 ta guruhda amaliy mashg‘ulotlar rejalashtirilgan.',
    isRead: false,
    targetModule: 'schedule',
    targetRole: 'all',
    dedupKey: 'lesson_29_11_2026',
    status: 'Faol',
    createdAt: '29.11.2026 08:30',
    updatedAt: now,
    createdBy: 'system'
  }, {
    id: 'ntf_3',
    type: 'Yangi uyga vazifa',
    title: 'Tekshirilmagan uyga vazifalar',
    message: 'O‘quvchilar tomonidan yuborilgan yangi amaliy topshiriqlar baholashni kutmoqda.',
    isRead: false,
    targetModule: 'homework',
    targetRole: 'teacher',
    dedupKey: 'hw_pending_nov',
    status: 'Faol',
    createdAt: '28.11.2026 19:00',
    updatedAt: now,
    createdBy: 'system'
  }, {
    id: 'ntf_4',
    type: 'Tug‘ilgan kun',
    title: 'Yaqinlashayotgan tug‘ilgan kun!',
    message: 'Ertaga (30.11) FE-101 guruhi o‘quvchisi Azizbek Karimovning tug‘ilgan kuni.',
    isRead: false,
    targetModule: 'students',
    targetRole: 'all',
    dedupKey: 'bday_std_1',
    status: 'Faol',
    createdAt: '29.11.2026 09:15',
    updatedAt: now,
    createdBy: 'system'
  }, {
    id: 'ntf_5',
    type: 'Yangi lid',
    title: 'Yangi murojaatlar kelib tushdi',
    message: 'Instagram va Telegram orqali 4 ta yangi lid ro‘yxatga olindi.',
    isRead: true,
    targetModule: 'leads',
    targetRole: 'admin',
    dedupKey: 'leads_new_29_11',
    status: 'Faol',
    createdAt: '28.11.2026 15:00',
    updatedAt: now,
    createdBy: 'system'
  }, {
    id: 'ntf_6',
    type: 'Xodim vazifasi',
    title: 'Muddati yaqinlashgan vazifalar',
    message: 'Noyabr oyi moliyaviy hisobotini yakunlash muddati 30.11.2026.',
    isRead: false,
    targetModule: 'tasks',
    targetRole: 'all',
    dedupKey: 'task_dl_30_11',
    status: 'Faol',
    createdAt: '29.11.2026 10:00',
    updatedAt: now,
    createdBy: 'system'
  }];
  const users = [{
    id: 'usr_dir',
    username: 'director',
    passwordHint: 'Demo123!',
    fullName: 'Sobirov Muhammad',
    role: 'director',
    phone: '+998 90 000 00 01',
    email: 'director@itacademy.uz',
    avatar: 'SM',
    linkedEntityId: 'emp_dir',
    status: 'Faol',
    createdAt: '01.01.2026',
    updatedAt: now,
    createdBy: 'system'
  }, {
    id: 'usr_adm',
    username: 'admin',
    passwordHint: 'Demo123!',
    fullName: 'Nilufar Qodirova',
    role: 'admin',
    phone: '+998 90 000 00 02',
    email: 'admin@itacademy.uz',
    avatar: 'NQ',
    linkedEntityId: 'emp_adm1',
    status: 'Faol',
    createdAt: '01.01.2026',
    updatedAt: now,
    createdBy: 'system'
  }, {
    id: 'usr_tch',
    username: 'teacher',
    passwordHint: 'Demo123!',
    fullName: 'Jasur Toshmatov',
    role: 'teacher',
    phone: '+998 90 000 01 01',
    email: 'jasur@itacademy.uz',
    avatar: 'JT',
    linkedEntityId: 'emp_t1',
    status: 'Faol',
    createdAt: '01.01.2026',
    updatedAt: now,
    createdBy: 'system'
  }, {
    id: 'usr_std',
    username: 'student',
    passwordHint: 'Demo123!',
    fullName: 'Azizbek Karimov',
    role: 'student',
    phone: '+998 90 100 10 20',
    email: 'azizbek@student.itacademy.uz',
    avatar: 'AK',
    linkedEntityId: 'std_1',
    status: 'Faol',
    createdAt: '01.09.2026',
    updatedAt: now,
    createdBy: 'system'
  }];
  const auditLogs = [{
    id: 'aud_1',
    userId: 'usr_dir',
    userName: 'Sobirov Muhammad',
    userRole: 'director',
    action: 'LOGIN',
    module: 'Tizim',
    objectId: 'usr_dir',
    timestamp: '29.11.2026 09:00',
    changedFields: 'Sessiya',
    oldValue: '-',
    newValue: 'Direktor tizimga kirdi',
    status: 'Faol',
    createdAt: '29.11.2026',
    updatedAt: now,
    createdBy: 'usr_dir'
  }, {
    id: 'aud_2',
    userId: 'usr_adm',
    userName: 'Nilufar Qodirova',
    userRole: 'admin',
    action: 'PAYMENT',
    module: 'Moliya',
    objectId: 'pay_35',
    timestamp: '28.11.2026 14:15',
    changedFields: 'amount, status',
    oldValue: '0 so‘m',
    newValue: '1 080 000 so‘m (Tasdiqlangan)',
    status: 'Faol',
    createdAt: '28.11.2026',
    updatedAt: now,
    createdBy: 'usr_adm'
  }, {
    id: 'aud_3',
    userId: 'usr_tch',
    userName: 'Jasur Toshmatov',
    userRole: 'teacher',
    action: 'ATTENDANCE',
    module: 'Davomat',
    objectId: 'grp_1',
    timestamp: '27.11.2026 16:05',
    changedFields: 'Davomat jurnali',
    oldValue: 'Belgilanmagan',
    newValue: 'FE-101 guruhi davomati kiritildi',
    status: 'Faol',
    createdAt: '27.11.2026',
    updatedAt: now,
    createdBy: 'usr_tch'
  }, {
    id: 'aud_4',
    userId: 'usr_dir',
    userName: 'Sobirov Muhammad',
    userRole: 'director',
    action: 'CREATE',
    module: 'Sertifikatlar',
    objectId: 'cert_5',
    timestamp: '05.11.2026 17:30',
    changedFields: 'certificateNumber',
    oldValue: '-',
    newValue: 'ITA-2026-005 berildi',
    status: 'Faol',
    createdAt: '05.11.2026',
    updatedAt: now,
    createdBy: 'usr_dir'
  }];
  const settings = {
    academyName: 'IT Academy Uzbekistan',
    logoText: 'ITA',
    phone: '+998 71 200 00 01',
    email: 'info@itacademy.uz',
    address: 'Toshkent sh., Yunusobod tumani, Amir Temur shoh ko‘chasi, 108-uy',
    directorName: 'Sobirov Muhammad',
    workingHours: 'Dushanba - Shanba, 08:30 - 21:00',
    theme: 'light',
    sidebarCollapsed: false,
    primaryColor: '#6366F1',
    language: 'O‘zbek (Lotin)',
    currency: 'UZS (so‘m)',
    defaultPaymentDay: 5,
    reminderDaysBefore: 3,
    maxDiscountPercent: 50,
    minAttendanceForCert: 75,
    minScoreForCert: 60,
    requireCourseCompletedForCert: false,
    ratingWeights: {
      exam: 50,
      homework: 30,
      attendance: 20
    },
    integrations: {
      telegramChatId: '@it_academy_uz_channel',
      telegramEnabled: true,
      smsSenderName: 'IT-ACADEMY',
      smsEnabled: true,
      clickMerchantId: 'DEMO_CLICK_MERCHANT_01',
      paymeMerchantId: 'DEMO_PAYME_MERCHANT_01',
      uzumMerchantId: 'DEMO_UZUM_MERCHANT_01'
    }
  };
  return {
    schemaVersion: SCHEMA_VERSION,
    users,
    students,
    leads,
    courses,
    groups,
    enrollments,
    teachers,
    employees,
    rooms,
    schedules,
    attendance,
    qrSessions: [],
    invoices,
    payments,
    expenses,
    salaries,
    homework,
    submissions,
    exams,
    examResults,
    certificates,
    tasks,
    notifications,
    messageTemplates,
    messageLogs,
    kpiRecords,
    auditLogs,
    settings
  };
}
const memoryStorageFallback = {};
function safeStorageGet(key) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {}
  return memoryStorageFallback[key] || null;
}
function safeStorageSet(key, value) {
  memoryStorageFallback[key] = value;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
    return true;
  } catch {
    return true;
  }
}
function loadDatabase() {
  const seed = createInitialSeedData();
  try {
    const raw = safeStorageGet(STORAGE_KEY);
    if (!raw) {
      safeStorageSet(STORAGE_KEY, JSON.stringify(seed));
      return {
        db: seed
      };
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.students) || !Array.isArray(parsed.courses)) {
      safeStorageSet(STORAGE_KEY, JSON.stringify(seed));
      return {
        db: seed
      };
    }
    return {
      db: {
        ...seed,
        ...parsed,
        settings: {
          ...seed.settings,
          ...(parsed.settings || {})
        }
      }
    };
  } catch {
    return {
      db: seed
    };
  }
}
function saveDatabase(db) {
  const ok = safeStorageSet(STORAGE_KEY, JSON.stringify(db));
  return {
    ok
  };
}
function getStorageUsageKB(db) {
  try {
    const str = JSON.stringify(db);
    const bytes = new Blob([str]).size;
    const kb = Math.round(bytes / 1024 * 10) / 10;
    const percentOf5MB = Math.min(100, Math.round(bytes / (5 * 1024 * 1024) * 1000) / 10);
    return {
      kb,
      percentOf5MB
    };
  } catch {
    return {
      kb: 120,
      percentOf5MB: 2.4
    };
  }
}
function validateBackupSchema(data) {
  if (!data || typeof data !== 'object') return {
    valid: false,
    reason: 'JSON obyekt emas.'
  };
  const requiredArrays = ['users', 'students', 'leads', 'courses', 'groups', 'enrollments', 'employees', 'rooms', 'schedules', 'attendance', 'invoices', 'payments', 'expenses', 'homework', 'exams', 'certificates', 'tasks'];
  for (const key of requiredArrays) {
    if (!Array.isArray(data[key])) {
      return {
        valid: false,
        reason: `Majburiy kolleksiya topilmadi yoki noto‘g‘ri formatda: "${key}"`
      };
    }
  }
  if (!data.settings || typeof data.settings !== 'object') {
    return {
      valid: false,
      reason: 'Sozlamalar (settings) bloki mavjud emas.'
    };
  }
  return {
    valid: true
  };
}
function formatUZS(amount) {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' so‘m';
}
function formatPhoneInput(val) {
  const digits = val.replace(/\D/g, '');
  const local = digits.startsWith('998') ? digits.slice(3) : digits;
  const p1 = local.slice(0, 2);
  const p2 = local.slice(2, 5);
  const p3 = local.slice(5, 7);
  const p4 = local.slice(7, 9);
  let res = '+998';
  if (p1) res += ` ${p1}`;
  if (p2) res += ` ${p2}`;
  if (p3) res += ` ${p3}`;
  if (p4) res += ` ${p4}`;
  return res;
}
function isValidUzbekPhone(phone) {
  return /^\+998 \d{2} \d{3} \d{2} \d{2}$/.test(phone.trim());
}
function parseDDMMYYYY(dateStr) {
  if (!dateStr) return 0;
  const clean = dateStr.split(' ')[0];
  const parts = clean.split('.');
  if (parts.length === 3) {
    const d = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const y = parseInt(parts[2], 10);
    return new Date(y, m, d).getTime();
  }
  const dash = clean.split('-');
  if (dash.length === 3) {
    return new Date(parseInt(dash[0], 10), parseInt(dash[1], 10) - 1, parseInt(dash[2], 10)).getTime();
  }
  return 0;
}
function toDDMMYYYY(isoOrDate) {
  if (!isoOrDate) return '29.11.2026';
  if (/^\d{2}\.\d{2}\.\d{4}$/.test(isoOrDate)) return isoOrDate;
  const parts = isoOrDate.split('-');
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  return isoOrDate;
}
function getTodayDDMMYYYY() {
  return '29.11.2026';
}
function getNowTimestamp() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `29.11.2026 ${hh}:${mm}`;
}
function calculateInvoiceBalance(invoice, payments, todayStr = '29.11.2026') {
  const confirmedPaid = payments.filter(p => p.invoiceId === invoice.id && p.status === 'Tasdiqlangan').reduce((sum, p) => sum + Math.round(p.amount), 0);
  const finalAmt = Math.max(0, Math.round(invoice.finalAmount));
  const debt = Math.max(0, finalAmt - confirmedPaid);
  const overpayment = Math.max(0, confirmedPaid - finalAmt);
  const isPastDue = parseDDMMYYYY(invoice.dueDate) < parseDDMMYYYY(todayStr);
  let status = 'To‘lanmagan';
  if (overpayment > 0) {
    status = 'Ortiqcha to‘lov mavjud';
  } else if (debt === 0 && finalAmt > 0) {
    status = 'To‘langan';
  } else if (confirmedPaid > 0 && debt > 0) {
    status = isPastDue ? 'Muddati o‘tgan' : 'Qisman to‘langan';
  } else {
    status = isPastDue ? 'Muddati o‘tgan' : 'To‘lanmagan';
  }
  return {
    invoice,
    confirmedPaid,
    debt,
    overpayment,
    status
  };
}
function calculateStudentFinancials(studentId, invoices, payments) {
  const stdInvoices = invoices.filter(i => i.studentId === studentId);
  let totalBilled = 0;
  let totalPaid = 0;
  let totalDebt = 0;
  let totalOverpayment = 0;
  stdInvoices.forEach(inv => {
    const bal = calculateInvoiceBalance(inv, payments);
    totalBilled += inv.finalAmount;
    totalPaid += bal.confirmedPaid;
    totalDebt += bal.debt;
    totalOverpayment += bal.overpayment;
  });
  return {
    totalBilled,
    totalPaid,
    totalDebt,
    totalOverpayment
  };
}
function calculateAttendancePercentage(records) {
  const valid = records.filter(r => r.status !== 'Belgilanmagan');
  if (valid.length === 0) {
    return {
      percent: 0,
      markedCount: 0,
      presentCount: 0
    };
  }
  const presentOrLate = valid.filter(r => r.status === 'Keldi' || r.status === 'Kechikdi').length;
  const percent = Math.round(presentOrLate / valid.length * 1000) / 10;
  return {
    percent,
    markedCount: valid.length,
    presentCount: presentOrLate
  };
}
function calculateAllStudentRatings(db, filterGroupId, filterCourseId) {
  const wExam = db.settings.ratingWeights.exam / 100;
  const wHw = db.settings.ratingWeights.homework / 100;
  const wAtt = db.settings.ratingWeights.attendance / 100;
  const pool = db.students.filter(s => {
    if (s.status === 'Arxivlangan') return false;
    if (filterGroupId && s.groupId !== filterGroupId) return false;
    if (filterCourseId && s.courseId !== filterCourseId) return false;
    return true;
  });
  const rows = pool.map(student => {
    const exResults = db.examResults.filter(er => er.studentId === student.id);
    const hasExam = exResults.length > 0;
    const examPercent = hasExam ? Math.round(exResults.reduce((acc, r) => acc + r.percentage, 0) / exResults.length * 10) / 10 : 0;
    const gradedSubs = db.submissions.filter(sub => sub.studentId === student.id && sub.score !== null);
    const hasHomework = gradedSubs.length > 0;
    let homeworkPercent = 0;
    if (hasHomework) {
      const pcts = gradedSubs.map(sub => {
        const hw = db.homework.find(h => h.id === sub.homeworkId);
        const max = hw && hw.maxScore > 0 ? hw.maxScore : 100;
        return Math.min(100, (sub.score || 0) / max * 100);
      });
      homeworkPercent = Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length * 10) / 10;
    }
    const attRecords = db.attendance.filter(a => a.studentId === student.id);
    const attStats = calculateAttendancePercentage(attRecords);
    const hasAttendance = attStats.markedCount > 0;
    const attendancePercent = attStats.percent;
    let activeWeightSum = 0;
    let weightedSum = 0;
    if (hasExam) {
      activeWeightSum += wExam;
      weightedSum += examPercent * wExam;
    }
    if (hasHomework) {
      activeWeightSum += wHw;
      weightedSum += homeworkPercent * wHw;
    }
    if (hasAttendance) {
      activeWeightSum += wAtt;
      weightedSum += attendancePercent * wAtt;
    }
    const isProvisional = !(hasExam && hasHomework && hasAttendance);
    const rawRating = activeWeightSum > 0 ? weightedSum / activeWeightSum : 0;
    const totalRating = Math.min(100, Math.max(0, Math.round(rawRating * 10) / 10));
    return {
      student,
      examPercent,
      hasExam,
      homeworkPercent,
      hasHomework,
      attendancePercent,
      hasAttendance,
      totalRating,
      isProvisional
    };
  });
  rows.sort((a, b) => b.totalRating - a.totalRating);
  return rows.map((r, i) => ({
    ...r,
    rank: i + 1
  }));
}
function exportToExcelXML(filename, sheetTitle, headers, rows) {
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n`;
  xml += `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n`;
  xml += `<Styles><Style ss:ID="hdr"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#4F46E5" ss:Pattern="Solid"/></Style></Styles>\n`;
  xml += `<Worksheet ss:Name="${esc(sheetTitle.slice(0, 28))}"><Table>\n`;
  xml += `<Row>` + headers.map(h => `<Cell ss:StyleID="hdr"><Data ss:Type="String">${esc(h)}</Data></Cell>`).join('') + `</Row>\n`;
  rows.forEach(r => {
    xml += `<Row>` + r.map(cell => {
      const isNum = typeof cell === 'number' && Number.isFinite(cell);
      return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${esc(cell)}</Data></Cell>`;
    }).join('') + `</Row>\n`;
  });
  xml += `</Table></Worksheet></Workbook>`;
  const blob = new Blob([xml], {
    type: 'application/vnd.ms-excel;charset=utf-8;'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
function exportToCSV(filename, headers, rows) {
  const escCSV = val => {
    const s = String(val ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const content = '\uFEFF' + [headers.map(escCSV).join(','), ...rows.map(r => r.map(escCSV).join(','))].join('\r\n');
  const blob = new Blob([content], {
    type: 'text/csv;charset=utf-8;'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
const QRCodeSVG = ({
  value,
  size = 160
}) => {
  const gridSize = 21;
  const matrix = useMemo(() => {
    const grid = Array.from({
      length: gridSize
    }, () => Array(gridSize).fill(false));
    const isReserved = Array.from({
      length: gridSize
    }, () => Array(gridSize).fill(false));
    const placeFinder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = r0 + r;
          const cc = c0 + c;
          if (rr >= 0 && rr < gridSize && cc >= 0 && cc < gridSize) {
            isReserved[rr][cc] = true;
            if (r >= 0 && r <= 6 && c >= 0 && c <= 6) {
              const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
              const onInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
              grid[rr][cc] = onBorder || onInner;
            }
          }
        }
      }
    };
    placeFinder(0, 0);
    placeFinder(0, gridSize - 7);
    placeFinder(gridSize - 7, 0);
    for (let i = 8; i < gridSize - 8; i++) {
      isReserved[6][i] = true;
      isReserved[i][6] = true;
      grid[6][i] = i % 2 === 0;
      grid[i][6] = i % 2 === 0;
    }
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    let bitIdx = 0;
    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < gridSize; c++) {
        if (!isReserved[r][c]) {
          const charCode = value.charCodeAt(bitIdx % Math.max(1, value.length)) || 65;
          const mix = (hash >>> bitIdx % 24 ^ charCode * (r + 1) * (c + 3)) & 1;
          grid[r][c] = mix === 1;
          bitIdx++;
        }
      }
    }
    return grid;
  }, [value]);
  return React.createElement("svg", {
    width: size,
    height: size,
    viewBox: `0 0 ${gridSize + 2} ${gridSize + 2}`,
    className: "bg-white p-1.5 rounded-xl border border-slate-200 shadow-sm inline-block"
  }, React.createElement("rect", {
    width: gridSize + 2,
    height: gridSize + 2,
    fill: "#FFFFFF"
  }), matrix.map((row, r) => row.map((cell, c) => cell ? React.createElement("rect", {
    key: `${r}_${c}`,
    x: c + 1,
    y: r + 1,
    width: 1,
    height: 1,
    fill: "#0F172A"
  }) : null)));
};
const Badge = ({
  children,
  variant = 'neutral',
  className = ''
}) => {
  const styles = {
    primary: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
    success: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    warning: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    danger: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    info: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    neutral: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
  };
  return React.createElement("span", {
    className: `inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${styles[variant]} ${className}`
  }, children);
};
function getStatusVariant(status) {
  const s = status.toLowerCase();
  if (s.includes('faol') || s.includes('to‘langan') || s.includes('tasdiqlangan') || s.includes('keldi') || s.includes('o‘quvchiga aylandi') || s.includes('bajarildi') || s.includes('o‘tdi') || s.includes('baholangan')) return 'success';
  if (s.includes('qisman') || s.includes('kutilmoqda') || s.includes('kechikdi') || s.includes('sinov') || s.includes('bajarilmoqda') || s.includes('tekshirilmoqda') || s.includes('shakllanmoqda')) return 'warning';
  if (s.includes('qarzdor') || s.includes('to‘lanmagan') || s.includes('muddati o‘tgan') || s.includes('kelmadi') || s.includes('rad etildi') || s.includes('bekor') || s.includes('tark etgan') || s.includes('o‘tmadi') || s.includes('shoshilinch')) return 'danger';
  if (s.includes('yangi') || s.includes('qiziqmoqda') || s.includes('bog‘lanildi') || s.includes('ortiqcha') || s.includes('yakunlangan') || s.includes('tugatgan')) return 'info';
  return 'neutral';
}
const Modal = ({
  isOpen,
  onClose,
  title,
  children,
  maxWidth = 'max-w-2xl'
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = e => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);
  if (!isOpen) return null;
  return React.createElement("div", {
    className: "fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto"
  }, React.createElement("div", {
    className: `bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full ${maxWidth} overflow-hidden my-8 animate-in fade-in zoom-in-95 duration-150`
  }, React.createElement("div", {
    className: "flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/80"
  }, React.createElement("h3", {
    className: "text-lg font-bold text-slate-900 dark:text-white"
  }, title), React.createElement("button", {
    type: "button",
    onClick: onClose,
    "aria-label": "Yopish",
    className: "p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
  }, React.createElement(X, {
    className: "w-5 h-5"
  }))), React.createElement("div", {
    className: "p-6 max-h-[80vh] overflow-y-auto"
  }, children)));
};
const ConfirmDialog = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Tasdiqlash',
  variant = 'danger'
}) => {
  return React.createElement(Modal, {
    isOpen: isOpen,
    onClose: onClose,
    title: title,
    maxWidth: "max-w-md"
  }, React.createElement("div", {
    className: "space-y-4"
  }, React.createElement("div", {
    className: "flex items-start gap-3"
  }, React.createElement("div", {
    className: `p-2.5 rounded-xl shrink-0 ${variant === 'danger' ? 'bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400' : 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400'}`
  }, React.createElement(AlertTriangle, {
    className: "w-6 h-6"
  })), React.createElement("p", {
    className: "text-sm text-slate-600 dark:text-slate-300 leading-relaxed"
  }, message)), React.createElement("div", {
    className: "flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: onClose,
    className: "px-4 py-2 rounded-xl text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "button",
    onClick: () => {
      onConfirm();
      onClose();
    },
    className: `px-4 py-2 rounded-xl text-sm font-semibold text-white shadow-sm ${variant === 'danger' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-indigo-600 hover:bg-indigo-700'}`
  }, confirmLabel))));
};
const Pagination = ({
  currentPage,
  totalItems,
  pageSize,
  onPageChange
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;
  return React.createElement("div", {
    className: "flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800/40"
  }, React.createElement("span", {
    className: "text-xs text-slate-500 dark:text-slate-400"
  }, "Jami ", React.createElement("strong", {
    className: "text-slate-700 dark:text-slate-200"
  }, totalItems), " tadan", ' ', React.createElement("strong", {
    className: "text-slate-700 dark:text-slate-200"
  }, (currentPage - 1) * pageSize + 1), "\u2013", React.createElement("strong", {
    className: "text-slate-700 dark:text-slate-200"
  }, Math.min(totalItems, currentPage * pageSize)), " ko\u2018rsatilmoqda"), React.createElement("div", {
    className: "flex items-center gap-1"
  }, React.createElement("button", {
    type: "button",
    disabled: currentPage <= 1,
    onClick: () => onPageChange(currentPage - 1),
    className: "px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
  }, "Oldingi"), Array.from({
    length: Math.min(7, totalPages)
  }).map((...args) => args[1] + 1).map(p => React.createElement("button", {
    key: p,
    type: "button",
    onClick: () => onPageChange(p),
    className: `w-8 h-8 rounded-lg text-xs font-semibold transition-colors ${p === currentPage ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'}`
  }, p)), React.createElement("button", {
    type: "button",
    disabled: currentPage >= totalPages,
    onClick: () => onPageChange(currentPage + 1),
    className: "px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
  }, "Keyingi")));
};
function downloadDocumentAsHTMLPdf(doc) {
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let html = `<!DOCTYPE html><html lang="uz"><head><meta charset="UTF-8"><title>${esc(doc.title)}</title>`;
  html += `<style>
  body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif; color: #0f172a; margin: 32px; }
  .box { border: 2px solid #4f46e5; border-radius: 16px; padding: 28px; max-width: 840px; margin: 0 auto; }
  h1 { margin: 0 0 6px 0; color: #312e81; font-size: 24px; }
  .sub { color: #64748b; font-size: 13px; margin-bottom: 20px; }
  .meta { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; background: #f8fafc; padding: 14px; border-radius: 10px; margin-bottom: 18px; }
  .meta div { font-size: 13px; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 12px; }
  th { background: #4f46e5; color: white; text-align: left; padding: 8px 10px; }
  td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; }
  .ftr { margin-top: 24px; font-size: 12px; color: #475569; display: flex; justify-content: space-between; border-top: 1px dashed #cbd5e1; padding-top: 12px; }
 </style></head><body><div class="box">`;
  html += `<h1>${esc(doc.title)}</h1><div class="sub">${esc(doc.subtitle)}</div>`;
  html += `<div class="meta">` + doc.meta.map(m => `<div><strong>${esc(m.label)}:</strong> ${esc(m.value)}</div>`).join('') + `</div>`;
  if (doc.headers && doc.rows) {
    html += `<table><thead><tr>` + doc.headers.map(h => `<th>${esc(h)}</th>`).join('') + `</tr></thead><tbody>`;
    doc.rows.forEach(r => {
      html += `<tr>` + r.map(c => `<td>${esc(c)}</td>`).join('') + `</tr>`;
    });
    html += `</tbody></table>`;
  }
  html += `<div class="ftr"><span>${esc(doc.footerNote || 'IT Academy CRM v1.0 rasmiy hujjati')}</span><span>Sahifa 1 / 1</span></div>`;
  html += `</div></body></html>`;
  const blob = new Blob([html], {
    type: 'text/html;charset=utf-8'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${doc.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
const ErrorBoundary = ({
  children
}) => {
  return React.createElement(React.Fragment, null, children);
};
const PdfPreviewModal = ({
  doc,
  onClose
}) => {
  if (!doc) return null;
  const cert = doc.certificateData;
  return React.createElement(Modal, {
    isOpen: !!doc,
    onClose: onClose,
    title: `PDF Hujjat va Chop etish: ${doc.title}`,
    maxWidth: "max-w-4xl"
  }, React.createElement("div", {
    className: "space-y-4"
  }, React.createElement("div", {
    className: "flex flex-wrap items-center justify-between gap-2 bg-slate-100 dark:bg-slate-900/70 p-3 rounded-xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "text-xs text-slate-600 dark:text-slate-300"
  }, "Format: ", React.createElement("strong", null, "A4 PDF / Tayyor kvitansiya yoki sertifikat"), " \u2022 O\u2018zbek lotin shrifti qo\u2018llab-quvvatlanadi"), React.createElement("div", {
    className: "flex items-center gap-2"
  }, React.createElement("button", {
    type: "button",
    onClick: () => window.print(),
    className: "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50"
  }, React.createElement(Printer, {
    className: "w-3.5 h-3.5"
  }), " Chop etish (Print / Save PDF)"), React.createElement("button", {
    type: "button",
    onClick: () => downloadDocumentAsHTMLPdf(doc),
    className: "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
  }, React.createElement(Download, {
    className: "w-3.5 h-3.5"
  }), " Hujjatni yuklab olish"))), cert ? React.createElement("div", {
    className: `p-8 rounded-2xl border-4 relative overflow-hidden ${cert.template === 'Classic' ? 'bg-amber-50/70 border-amber-700 text-slate-900' : cert.template === 'Modern IT' ? 'bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 border-indigo-500 text-white' : 'bg-white border-indigo-600 text-slate-900 shadow-inner'}`
  }, React.createElement("div", {
    className: "flex items-start justify-between gap-4"
  }, React.createElement("div", null, React.createElement("span", {
    className: `inline-block px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${cert.template === 'Modern IT' ? 'bg-indigo-500/30 text-indigo-200 border border-indigo-400/30' : 'bg-indigo-100 text-indigo-800'}`
  }, cert.academyName, " \u2022 ", cert.template, " Shabloni"), React.createElement("h2", {
    className: "text-3xl font-extrabold mt-3 tracking-tight"
  }, "SERTIFIKAT"), React.createElement("p", {
    className: `text-xs mt-1 ${cert.template === 'Modern IT' ? 'text-slate-300' : 'text-slate-500'}`
  }, "Sertifikat raqami: ", React.createElement("strong", null, cert.certNumber), " \u2022 Berilgan sana: ", React.createElement("strong", null, cert.date))), React.createElement("div", {
    className: "text-right"
  }, React.createElement(QRCodeSVG, {
    value: doc.qrValue || cert.certNumber,
    size: 88
  }), React.createElement("div", {
    className: `text-[10px] mt-1 ${cert.template === 'Modern IT' ? 'text-slate-300' : 'text-slate-500'}`
  }, "Lokal ID tekshiruv kodi"))), React.createElement("div", {
    className: "my-8 text-center space-y-2 py-6 border-y border-dashed border-current/20"
  }, React.createElement("div", {
    className: `text-xs uppercase tracking-widest ${cert.template === 'Modern IT' ? 'text-indigo-300' : 'text-slate-500'}`
  }, "Ushbu sertifikat egasi"), React.createElement("div", {
    className: "text-3xl font-black tracking-wide text-indigo-600 dark:text-indigo-400"
  }, cert.studentName), React.createElement("p", {
    className: `text-sm max-w-xl mx-auto pt-2 ${cert.template === 'Modern IT' ? 'text-slate-200' : 'text-slate-700'}`
  }, React.createElement("strong", null, cert.academyName), " o\u2018quv markazida ", React.createElement("strong", null, "\u201C", cert.courseName, "\u201D"), " (", cert.duration, ") o\u2018quv kursini muvaffaqiyatli tamomladi va yakuniy baholashda ", React.createElement("strong", null, cert.score, "%"), " natija ko\u2018rsatdi.")), React.createElement("div", {
    className: "flex items-center justify-between text-xs pt-2"
  }, React.createElement("div", null, React.createElement("div", {
    className: "font-bold"
  }, cert.directorName), React.createElement("div", {
    className: "opacity-70"
  }, "O\u2018quv markazi direktori (Imzo: _____________)")), React.createElement("div", {
    className: "text-right opacity-75"
  }, React.createElement("div", null, "Eslatma: QR kod faqat lokal CRM bazasi orqali tekshiriladi."), React.createElement("div", null, "Ommaviy onlayn tekshiruv uchun server (backend) talab etiladi.")))) : React.createElement("div", {
    className: "bg-white text-slate-900 border-2 border-slate-200 rounded-2xl p-6 space-y-4 shadow-sm"
  }, React.createElement("div", {
    className: "flex items-start justify-between border-b border-slate-200 pb-4"
  }, React.createElement("div", null, React.createElement("div", {
    className: "text-xs font-bold uppercase tracking-wider text-indigo-600"
  }, "RASMIY HUJJAT / HISOBOT"), React.createElement("h2", {
    className: "text-xl font-bold text-slate-900 mt-0.5"
  }, doc.title), React.createElement("p", {
    className: "text-xs text-slate-500"
  }, doc.subtitle)), doc.qrValue && React.createElement(QRCodeSVG, {
    value: doc.qrValue,
    size: 72
  })), React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs"
  }, doc.meta.map((m, idx) => React.createElement("div", {
    key: idx,
    className: "flex justify-between gap-2 border-b border-slate-200/60 pb-1"
  }, React.createElement("span", {
    className: "text-slate-500"
  }, m.label, ":"), React.createElement("span", {
    className: "font-semibold text-slate-900"
  }, m.value)))), doc.headers && doc.rows && React.createElement("div", {
    className: "overflow-x-auto border border-slate-200 rounded-xl"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-indigo-600 text-white"
  }, React.createElement("tr", null, doc.headers.map((h, i) => React.createElement("th", {
    key: i,
    className: "px-3 py-2 font-semibold"
  }, h)))), React.createElement("tbody", {
    className: "divide-y divide-slate-200"
  }, doc.rows.map((r, rIdx) => React.createElement("tr", {
    key: rIdx,
    className: "hover:bg-slate-50"
  }, r.map((cell, cIdx) => React.createElement("td", {
    key: cIdx,
    className: "px-3 py-2"
  }, cell))))))), React.createElement("div", {
    className: "flex items-center justify-between text-[11px] text-slate-500 pt-3 border-t border-dashed border-slate-300"
  }, React.createElement("span", null, doc.footerNote || 'IT Academy CRM v1.0 • Asia/Tashkent'), React.createElement("span", null, "Sahifa 1 / 1")))));
};
const LoginView = ({
  users,
  academyName,
  onLogin
}) => {
  const [username, setUsername] = useState('director');
  const [password, setPassword] = useState('Demo123!');
  const [error, setError] = useState('');
  const handleFormSubmit = e => {
    e.preventDefault();
    const matched = users.find(u => u.username.toLowerCase() === username.trim().toLowerCase());
    if (!matched || password !== 'Demo123!') {
      setError('Login yoki parol noto‘g‘ri! Demo parol: Demo123!');
      return;
    }
    onLogin(matched);
  };
  const quickSelectRole = u => {
    setUsername(u.username);
    setPassword('Demo123!');
    setError('');
    onLogin(u);
  };
  const roleDescriptions = {
    director: {
      label: 'Direktor',
      desc: 'To‘liq boshqaruv, moliya, KPI, audit log, sozlamalar va backup',
      badge: 'To‘liq ruxsat'
    },
    admin: {
      label: 'Administrator',
      desc: 'Lidlar, o‘quvchilar, guruhlar, jadval, to‘lovlar va xabarnomalar',
      badge: 'Operatsion'
    },
    teacher: {
      label: 'O‘qituvchi',
      desc: 'O‘z guruhlari, davomat, QR kod, uyga vazifa, imtihon va o‘z KPI',
      badge: 'Ta’lim / LMS'
    },
    student: {
      label: 'O‘quvchi',
      desc: 'Shaxsiy kabinet, jadval, vazifa topshirish, reyting, onlayn to‘lov',
      badge: 'Kabinet'
    }
  };
  return React.createElement("div", {
    className: "min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-center items-center p-4"
  }, React.createElement("div", {
    className: "max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
  }, React.createElement("div", {
    className: "lg:col-span-7 p-6 sm:p-8 bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 text-white flex flex-col justify-between"
  }, React.createElement("div", null, React.createElement("div", {
    className: "inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-sm text-xs font-semibold"
  }, React.createElement(GraduationCap, {
    className: "w-4 h-4"
  }), " CRM + LMS + ERP Tizimi v1.0"), React.createElement("h1", {
    className: "text-2xl sm:text-3xl font-extrabold mt-4 tracking-tight"
  }, academyName), React.createElement("p", {
    className: "text-xs sm:text-sm text-indigo-100 mt-2 leading-relaxed"
  }, "O\u2018quv markazi jarayonlarini avtomatlashtirish, lidlar voronkasi, moliya, QR davomat, LMS uyga vazifalar, reyting va sertifikatlar yagona tizimda."), React.createElement("div", {
    className: "mt-6"
  }, React.createElement("div", {
    className: "text-xs font-bold uppercase tracking-wider text-indigo-200 mb-3"
  }, "1-klik orqali tezkor demo kirish (4 ta rol):"), React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 gap-2.5"
  }, users.map(u => {
    const info = roleDescriptions[u.role];
    return React.createElement("button", {
      key: u.id,
      type: "button",
      onClick: () => quickSelectRole(u),
      className: "text-left p-3.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/15 transition-all group"
    }, React.createElement("div", {
      className: "flex items-center justify-between"
    }, React.createElement("span", {
      className: "font-bold text-sm text-white group-hover:translate-x-0.5 transition-transform"
    }, info.label), React.createElement("span", {
      className: "text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/40 border border-indigo-300/30 font-semibold"
    }, u.username)), React.createElement("div", {
      className: "text-xs font-medium text-indigo-100 mt-0.5"
    }, u.fullName), React.createElement("p", {
      className: "text-[11px] text-indigo-200/80 mt-1 line-clamp-2"
    }, info.desc));
  })))), React.createElement("div", {
    className: "mt-6 pt-4 border-t border-white/15 text-[11px] text-indigo-200 flex items-start gap-2"
  }, React.createElement(Shield, {
    className: "w-4 h-4 shrink-0 mt-0.5 text-amber-300"
  }), React.createElement("span", null, React.createElement("strong", null, "Xavfsizlik eslatmasi:"), " Ushbu tizim LocalStorage asosida demo autentifikatsiya bilan ishlaydi va server darajasidagi himoyani ta\u2019minlamaydi. Haqiqiy parollar va bank karta ma\u2019lumotlarini kiritmang."))), React.createElement("div", {
    className: "lg:col-span-5 p-6 sm:p-8 flex flex-col justify-center"
  }, React.createElement("h2", {
    className: "text-xl font-bold text-slate-900 dark:text-white"
  }, "Tizimga kirish"), React.createElement("p", {
    className: "text-xs text-slate-500 dark:text-slate-400 mt-1"
  }, "Login va parolni kiriting yoki chap tomondagi demo akkauntlardan birini tanlang."), React.createElement("form", {
    onSubmit: handleFormSubmit,
    className: "mt-6 space-y-4"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
  }, "Login (director / admin / teacher / student)"), React.createElement("input", {
    type: "text",
    value: username,
    onChange: e => setUsername(e.target.value),
    required: true,
    className: "w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500",
    placeholder: "director"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
  }, "Parol (Demo123!)"), React.createElement("input", {
    type: "password",
    value: password,
    onChange: e => setPassword(e.target.value),
    required: true,
    className: "w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500",
    placeholder: "Demo123!"
  })), error && React.createElement("div", {
    className: "p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-600 dark:text-rose-300"
  }, error), React.createElement("button", {
    type: "submit",
    className: "w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm shadow-md transition-colors"
  }, "Kirish")), React.createElement("div", {
    className: "mt-6 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1 text-slate-600 dark:text-slate-300"
  }, React.createElement("div", {
    className: "font-semibold text-slate-800 dark:text-slate-200"
  }, "Demo kirish ma\u2019lumotlari:"), React.createElement("div", null, "\u2022 Direktor: ", React.createElement("code", {
    className: "font-mono text-indigo-600 dark:text-indigo-400"
  }, "director"), " / ", React.createElement("code", {
    className: "font-mono"
  }, "Demo123!")), React.createElement("div", null, "\u2022 Administrator: ", React.createElement("code", {
    className: "font-mono text-indigo-600 dark:text-indigo-400"
  }, "admin"), " / ", React.createElement("code", {
    className: "font-mono"
  }, "Demo123!")), React.createElement("div", null, "\u2022 O\u2018qituvchi: ", React.createElement("code", {
    className: "font-mono text-indigo-600 dark:text-indigo-400"
  }, "teacher"), " / ", React.createElement("code", {
    className: "font-mono"
  }, "Demo123!")), React.createElement("div", null, "\u2022 O\u2018quvchi: ", React.createElement("code", {
    className: "font-mono text-indigo-600 dark:text-indigo-400"
  }, "student"), " / ", React.createElement("code", {
    className: "font-mono"
  }, "Demo123!"))))));
};
const DashboardView = ({
  db,
  currentUser,
  onNavigate
}) => {
  const [dateFilter, setDateFilter] = useState('month');
  const [customStart, setCustomStart] = useState('2026-11-01');
  const [customEnd, setCustomEnd] = useState('2026-11-30');
  const isDateInSelectedRange = dateStr => {
    const ts = parseDDMMYYYY(dateStr);
    if (!ts) return true;
    if (dateFilter === 'today') return dateStr.startsWith('29.11.2026');
    if (dateFilter === 'week') return ts >= parseDDMMYYYY('23.11.2026') && ts <= parseDDMMYYYY('30.11.2026');
    if (dateFilter === 'month') return dateStr.includes('.11.2026');
    if (dateFilter === 'prev_month') return dateStr.includes('.10.2026');
    if (dateFilter === 'year') return dateStr.includes('2026');
    if (dateFilter === 'custom') {
      const s = parseDDMMYYYY(toDDMMYYYY(customStart));
      const e = parseDDMMYYYY(toDDMMYYYY(customEnd));
      return ts >= s && ts <= e;
    }
    return true;
  };
  const ratings = useMemo(() => calculateAllStudentRatings(db), [db]);
  if (currentUser.role === 'student') {
    const stdId = currentUser.linkedEntityId || 'std_1';
    const student = db.students.find(s => s.id === stdId) || db.students[0];
    const course = db.courses.find(c => c.id === student.courseId);
    const group = db.groups.find(g => g.id === student.groupId);
    const fin = calculateStudentFinancials(student.id, db.invoices, db.payments);
    const myRating = ratings.find(r => r.student.id === student.id);
    const mySchedules = db.schedules.filter(s => s.groupId === student.groupId);
    const myHomeworks = db.homework.filter(h => h.groupId === student.groupId);
    const myCerts = db.certificates.filter(c => c.studentId === student.id && c.status === 'Faol');
    return React.createElement("div", {
      className: "space-y-6"
    }, React.createElement("div", {
      className: "bg-gradient-to-r from-indigo-600 to-indigo-800 rounded-2xl p-6 text-white flex flex-wrap items-center justify-between gap-4 shadow-lg"
    }, React.createElement("div", null, React.createElement("span", {
      className: "px-2.5 py-1 rounded-full bg-white/15 text-xs font-semibold"
    }, "O\u2018quvchi shaxsiy kabineti"), React.createElement("h2", {
      className: "text-2xl font-extrabold mt-2"
    }, "Xush kelibsiz, ", student.firstName, " ", student.lastName, "!"), React.createElement("p", {
      className: "text-xs text-indigo-100 mt-1"
    }, "Kurs: ", React.createElement("strong", null, course?.name), " \u2022 Guruh: ", React.createElement("strong", null, group?.name), " (", group?.days, " ", group?.startTime, "\u2013", group?.endTime, ")")), React.createElement("div", {
      className: "flex items-center gap-2"
    }, React.createElement("button", {
      type: "button",
      onClick: () => onNavigate('homework'),
      className: "px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold"
    }, "Vazifalarni ko\u2018rish"), React.createElement("button", {
      type: "button",
      onClick: () => onNavigate('finance'),
      className: "px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-xs font-bold shadow-sm"
    }, "Onlayn to\u2018lov (", fin.totalDebt > 0 ? formatUZS(fin.totalDebt) : 'Qarzdorlik yo‘q', ")"))), React.createElement("div", {
      className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
    }, React.createElement("div", {
      onClick: () => onNavigate('rating'),
      className: "cursor-pointer bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-indigo-500 transition-all"
    }, React.createElement("div", {
      className: "text-xs text-slate-500 dark:text-slate-400"
    }, "Umumiy reyting va o\u2018rin"), React.createElement("div", {
      className: "text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 mt-1"
    }, myRating?.totalRating || 0, " ball ", React.createElement("span", {
      className: "text-sm font-semibold text-slate-500"
    }, "(#", myRating?.rank || 1, "-o\u2018rin)")), React.createElement("div", {
      className: "text-[11px] text-slate-400 mt-1"
    }, "Jami ", ratings.length, " ta faol o\u2018quvchi ichida")), React.createElement("div", {
      onClick: () => onNavigate('attendance'),
      className: "cursor-pointer bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-indigo-500 transition-all"
    }, React.createElement("div", {
      className: "text-xs text-slate-500 dark:text-slate-400"
    }, "Davomat ko\u2018rsatkichi"), React.createElement("div", {
      className: "text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1"
    }, myRating?.attendancePercent || 0, "%"), React.createElement("div", {
      className: "text-[11px] text-slate-400 mt-1"
    }, "QR davomat va dars jurnali bo\u2018yicha")), React.createElement("div", {
      onClick: () => onNavigate('homework'),
      className: "cursor-pointer bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-indigo-500 transition-all"
    }, React.createElement("div", {
      className: "text-xs text-slate-500 dark:text-slate-400"
    }, "Uyga vazifalar va Imtihon"), React.createElement("div", {
      className: "text-2xl font-extrabold text-sky-600 dark:text-sky-400 mt-1"
    }, myRating?.homeworkPercent || 0, "% / ", myRating?.examPercent || 0, "%"), React.createElement("div", {
      className: "text-[11px] text-slate-400 mt-1"
    }, myHomeworks.length, " ta topshiriq biriktirilgan")), React.createElement("div", {
      onClick: () => onNavigate('finance'),
      className: "cursor-pointer bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-indigo-500 transition-all"
    }, React.createElement("div", {
      className: "text-xs text-slate-500 dark:text-slate-400"
    }, "Joriy qarzdorlik holati"), React.createElement("div", {
      className: `text-2xl font-extrabold mt-1 ${fin.totalDebt > 0 ? 'text-rose-600' : 'text-emerald-600'}`
    }, formatUZS(fin.totalDebt)), React.createElement("div", {
      className: "text-[11px] text-slate-400 mt-1"
    }, "Jami to\u2018langan: ", formatUZS(fin.totalPaid)))), React.createElement("div", {
      className: "grid grid-cols-1 lg:grid-cols-2 gap-6"
    }, React.createElement("div", {
      className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-5"
    }, React.createElement("h3", {
      className: "text-sm font-bold text-slate-900 dark:text-white mb-3"
    }, "Guruh dars jadvali (", group?.name, ")"), React.createElement("div", {
      className: "space-y-2.5"
    }, mySchedules.map(sch => React.createElement("div", {
      key: sch.id,
      className: "flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-700 text-xs"
    }, React.createElement("div", null, React.createElement("div", {
      className: "font-semibold text-slate-800 dark:text-slate-200"
    }, sch.topic), React.createElement("div", {
      className: "text-slate-500"
    }, sch.date, " \u2022 ", sch.startTime, "\u2013", sch.endTime)), React.createElement(Badge, {
      variant: getStatusVariant(sch.status)
    }, sch.status))))), React.createElement("div", {
      className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-5"
    }, React.createElement("h3", {
      className: "text-sm font-bold text-slate-900 dark:text-white mb-3"
    }, "Sertifikatlar va Yutuqlar"), myCerts.length === 0 ? React.createElement("div", {
      className: "p-6 text-center text-xs text-slate-500 bg-slate-50 dark:bg-slate-900/40 rounded-xl"
    }, "Kurs yakunlangach va mezonlar bajarilgach sertifikat shu yerda aks etadi.") : React.createElement("div", {
      className: "space-y-2.5"
    }, myCerts.map(c => React.createElement("div", {
      key: c.id,
      className: "p-3 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 flex items-center justify-between text-xs"
    }, React.createElement("div", null, React.createElement("div", {
      className: "font-bold text-indigo-900 dark:text-indigo-200"
    }, "Sertifikat #", c.certificateNumber), React.createElement("div", {
      className: "text-slate-500"
    }, "Natija: ", c.finalScore, "% \u2022 Berilgan: ", c.issueDate)), React.createElement("button", {
      type: "button",
      onClick: () => onNavigate('certificates'),
      className: "px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold"
    }, "Ko\u2018rish")))))));
  }
  if (currentUser.role === 'teacher') {
    const teacherId = currentUser.linkedEntityId || 'emp_t1';
    const myGroups = db.groups.filter(g => g.teacherId === teacherId);
    const myGroupIds = new Set(myGroups.map(g => g.id));
    const myStudents = db.students.filter(s => myGroupIds.has(s.groupId) && s.status === 'Faol');
    const mySchedules = db.schedules.filter(s => s.teacherId === teacherId);
    const pendingSubmissions = db.submissions.filter(sub => myGroupIds.has(sub.groupId) && sub.status !== 'Baholangan');
    const myAtt = calculateAttendancePercentage(db.attendance.filter(a => myGroupIds.has(a.groupId)));
    const myTasks = db.tasks.filter(t => t.assigneeId === teacherId && t.stage !== 'Bajarildi');
    return React.createElement("div", {
      className: "space-y-6"
    }, React.createElement("div", {
      className: "bg-white dark:bg-slate-800 rounded-2xl p-6 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-4"
    }, React.createElement("div", null, React.createElement(Badge, {
      variant: "primary"
    }, "O\u2018qituvchi ish stoli"), React.createElement("h2", {
      className: "text-xl font-bold text-slate-900 dark:text-white mt-1"
    }, currentUser.fullName), React.createElement("p", {
      className: "text-xs text-slate-500 dark:text-slate-400"
    }, "Sizga biriktirilgan guruhlar: ", React.createElement("strong", null, myGroups.map(g => g.name).join(', ')))), React.createElement("div", {
      className: "flex flex-wrap items-center gap-2"
    }, React.createElement("button", {
      type: "button",
      onClick: () => onNavigate('attendance'),
      className: "px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
    }, React.createElement(QrCode, {
      className: "w-4 h-4"
    }), " Davomat & QR Sessiya"), React.createElement("button", {
      type: "button",
      onClick: () => onNavigate('homework'),
      className: "px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
    }, React.createElement(FileText, {
      className: "w-4 h-4"
    }), " Vazifalarni tekshirish (", pendingSubmissions.length, ")"))), React.createElement("div", {
      className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
    }, React.createElement("div", {
      onClick: () => onNavigate('groups'),
      className: "cursor-pointer bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-indigo-500"
    }, React.createElement("div", {
      className: "text-xs text-slate-500"
    }, "Mening guruhlarim"), React.createElement("div", {
      className: "text-2xl font-extrabold text-slate-900 dark:text-white mt-1"
    }, myGroups.length, " ta"), React.createElement("div", {
      className: "text-xs text-indigo-600 mt-1"
    }, myStudents.length, " nafar faol o\u2018quvchi")), React.createElement("div", {
      onClick: () => onNavigate('attendance'),
      className: "cursor-pointer bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-indigo-500"
    }, React.createElement("div", {
      className: "text-xs text-slate-500"
    }, "Guruhlar o\u2018rtacha davomati"), React.createElement("div", {
      className: "text-2xl font-extrabold text-emerald-600 mt-1"
    }, myAtt.percent, "%"), React.createElement("div", {
      className: "text-xs text-slate-400 mt-1"
    }, myAtt.markedCount, " ta belgilangan yozuv")), React.createElement("div", {
      onClick: () => onNavigate('homework'),
      className: "cursor-pointer bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-indigo-500"
    }, React.createElement("div", {
      className: "text-xs text-slate-500"
    }, "Tekshirilmagan javoblar"), React.createElement("div", {
      className: "text-2xl font-extrabold text-amber-600 mt-1"
    }, pendingSubmissions.length, " ta"), React.createElement("div", {
      className: "text-xs text-slate-400 mt-1"
    }, "LMS uyga vazifalar")), React.createElement("div", {
      onClick: () => onNavigate('tasks'),
      className: "cursor-pointer bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-indigo-500"
    }, React.createElement("div", {
      className: "text-xs text-slate-500"
    }, "Faol vazifalarim"), React.createElement("div", {
      className: "text-2xl font-extrabold text-indigo-600 mt-1"
    }, myTasks.length, " ta"), React.createElement("div", {
      className: "text-xs text-slate-400 mt-1"
    }, "KPI va topshiriqlar"))), React.createElement("div", {
      className: "grid grid-cols-1 lg:grid-cols-2 gap-6"
    }, React.createElement("div", {
      className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
    }, React.createElement("h3", {
      className: "text-sm font-bold text-slate-900 dark:text-white mb-3"
    }, "Mening dars jadvalim"), React.createElement("div", {
      className: "space-y-2"
    }, mySchedules.slice(0, 6).map(sch => {
      const grp = db.groups.find(g => g.id === sch.groupId);
      return React.createElement("div", {
        key: sch.id,
        className: "flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 text-xs"
      }, React.createElement("div", null, React.createElement("div", {
        className: "font-bold text-slate-800 dark:text-slate-200"
      }, grp?.name, " \u2014 ", sch.topic), React.createElement("div", {
        className: "text-slate-500"
      }, sch.date, " \u2022 ", sch.startTime, "\u2013", sch.endTime)), React.createElement(Badge, {
        variant: getStatusVariant(sch.status)
      }, sch.status));
    }))), React.createElement("div", {
      className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
    }, React.createElement("h3", {
      className: "text-sm font-bold text-slate-900 dark:text-white mb-3"
    }, "Mening vazifalarim"), React.createElement("div", {
      className: "space-y-2"
    }, myTasks.map(t => React.createElement("div", {
      key: t.id,
      className: "flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 text-xs"
    }, React.createElement("div", null, React.createElement("div", {
      className: "font-bold text-slate-800 dark:text-slate-200"
    }, t.title), React.createElement("div", {
      className: "text-slate-500"
    }, "Muddat: ", t.deadline)), React.createElement(Badge, {
      variant: getStatusVariant(t.priority)
    }, t.priority)))))));
  }
  const totalStudents = db.students.filter(s => s.status !== 'Arxivlangan').length;
  const activeStudents = db.students.filter(s => s.status === 'Faol').length;
  const newStudents = db.students.filter(s => isDateInSelectedRange(s.enrolledDate)).length;
  const newLeads = db.leads.filter(l => isDateInSelectedRange(l.inquiryDate)).length;
  const activeGroups = db.groups.filter(g => g.status === 'Faol').length;
  const activeTeachers = db.employees.filter(e => e.role === 'teacher' && e.status === 'Faol').length;
  const todayLessons = db.schedules.filter(s => s.date === '29.11.2026' || s.status === 'Rejalashtirilgan').length;
  const filteredPayments = db.payments.filter(p => p.status === 'Tasdiqlangan' && !p.isDemo && isDateInSelectedRange(p.date));
  const refundedPayments = db.payments.filter(p => p.status === 'Qaytarilgan' && !p.isDemo && isDateInSelectedRange(p.date));
  const monthlyIncome = Math.max(0, filteredPayments.reduce((s, p) => s + p.amount, 0) - refundedPayments.reduce((s, p) => s + p.amount, 0));
  const filteredExpenses = db.expenses.filter(e => e.status === 'Tasdiqlangan' && isDateInSelectedRange(e.date));
  const monthlyExpense = filteredExpenses.reduce((s, e) => s + e.amount, 0);
  const netCashFlow = monthlyIncome - monthlyExpense;
  const invoiceBalances = useMemo(() => db.invoices.map(inv => calculateInvoiceBalance(inv, db.payments)), [db.invoices, db.payments]);
  const totalDebt = invoiceBalances.reduce((s, b) => s + b.debt, 0);
  const overallAttendance = calculateAttendancePercentage(db.attendance.filter(a => isDateInSelectedRange(a.date))).percent;
  const financeChartData = useMemo(() => {
    const octInc = db.payments.filter(p => p.status === 'Tasdiqlangan' && !p.isDemo && p.period === '10.2026').reduce((s, p) => s + p.amount, 0);
    const octExp = db.expenses.filter(e => e.status === 'Tasdiqlangan' && e.period === '10.2026').reduce((s, e) => s + e.amount, 0);
    const novInc = db.payments.filter(p => p.status === 'Tasdiqlangan' && !p.isDemo && p.period === '11.2026').reduce((s, p) => s + p.amount, 0);
    const novExp = db.expenses.filter(e => e.status === 'Tasdiqlangan' && e.period === '11.2026').reduce((s, e) => s + e.amount, 0);
    return [{
      name: 'Avgust',
      Tushum: 28500000,
      Xarajat: 21000000
    }, {
      name: 'Sentyabr',
      Tushum: 34200000,
      Xarajat: 24500000
    }, {
      name: 'Oktabr',
      Tushum: octInc,
      Xarajat: octExp
    }, {
      name: 'Noyabr',
      Tushum: novInc,
      Xarajat: novExp
    }];
  }, [db.payments, db.expenses]);
  const studentGrowthData = [{
    oy: 'Avgust',
    Oquvchilar: 18,
    Lidlar: 12
  }, {
    oy: 'Sentyabr',
    Oquvchilar: 27,
    Lidlar: 19
  }, {
    oy: 'Oktabr',
    Oquvchilar: 36,
    Lidlar: 22
  }, {
    oy: 'Noyabr',
    Oquvchilar: totalStudents,
    Lidlar: db.leads.length
  }];
  const courseDistData = useMemo(() => {
    return db.courses.map(crs => ({
      name: crs.name.split(' ')[0],
      fullName: crs.name,
      value: db.students.filter(s => s.courseId === crs.id && s.status !== 'Arxivlangan').length,
      color: crs.color
    }));
  }, [db.courses, db.students]);
  const leadFunnelData = useMemo(() => {
    const stages = ['Yangi murojaat', 'Bog‘lanildi', 'Qiziqmoqda', 'Sinov darsi', 'To‘lov kutilmoqda', 'O‘quvchiga aylandi', 'Rad etildi'];
    return stages.map(stg => ({
      bosqich: stg,
      soni: db.leads.filter(l => l.stage === stg).length
    }));
  }, [db.leads]);
  const attendanceTrendData = useMemo(() => {
    const dates = ['16.11.2026', '18.11.2026', '20.11.2026', '23.11.2026', '25.11.2026', '27.11.2026'];
    return dates.map(dt => {
      const recs = db.attendance.filter(a => a.date === dt);
      return {
        sana: dt.slice(0, 5),
        Davomat: calculateAttendancePercentage(recs).percent
      };
    });
  }, [db.attendance]);
  const paymentStatusData = useMemo(() => {
    const counts = {
      'To‘langan': invoiceBalances.filter(b => b.status === 'To‘langan').length,
      'Qisman to‘langan': invoiceBalances.filter(b => b.status === 'Qisman to‘langan').length,
      'Muddati o‘tgan': invoiceBalances.filter(b => b.status === 'Muddati o‘tgan').length,
      'Ortiqcha to‘lov': invoiceBalances.filter(b => b.status === 'Ortiqcha to‘lov mavjud').length
    };
    return [{
      name: 'To‘langan',
      value: counts['To‘langan'],
      color: '#10B981'
    }, {
      name: 'Qisman',
      value: counts['Qisman to‘langan'],
      color: '#F59E0B'
    }, {
      name: 'Muddati o‘tgan',
      value: counts['Muddati o‘tgan'],
      color: '#EF4444'
    }, {
      name: 'Ortiqcha',
      value: counts['Ortiqcha to‘lov'],
      color: '#0EA5E9'
    }];
  }, [invoiceBalances]);
  const debtorStudents = useMemo(() => {
    return db.students.map(std => {
      const fin = calculateStudentFinancials(std.id, db.invoices, db.payments);
      return {
        student: std,
        debt: fin.totalDebt
      };
    }).filter(x => x.debt > 0).sort((a, b) => b.debt - a.debt);
  }, [db.students, db.invoices, db.payments]);
  const statCards = [{
    label: 'Jami o‘quvchilar',
    value: `${totalStudents} nafar`,
    sub: 'Arxivlanmagan kontingent',
    icon: Users,
    color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 dark:text-indigo-400',
    target: 'students'
  }, {
    label: 'Faol o‘quvchilar',
    value: `${activeStudents} nafar`,
    sub: 'Guruhlarda tahsil olmoqda',
    icon: UserCheck,
    color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-400',
    target: 'students'
  }, {
    label: 'Yangi o‘quvchilar',
    value: `+${newStudents} nafar`,
    sub: 'Tanlangan davrda qabul',
    icon: GraduationCap,
    color: 'text-sky-600 bg-sky-50 dark:bg-sky-950/60 dark:text-sky-400',
    target: 'students'
  }, {
    label: 'Yangi lidlar',
    value: `${newLeads} ta`,
    sub: `Jami voronkada: ${db.leads.length} ta`,
    icon: UserPlus,
    color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-400',
    target: 'leads'
  }, {
    label: 'Faol guruhlar',
    value: `${activeGroups} ta`,
    sub: `Jami guruhlar: ${db.groups.length} ta`,
    icon: Layers,
    color: 'text-purple-600 bg-purple-50 dark:bg-purple-950/60 dark:text-purple-400',
    target: 'groups'
  }, {
    label: 'Faol o‘qituvchilar',
    value: `${activeTeachers} nafar`,
    sub: 'Malakali IT mentorlar',
    icon: Briefcase,
    color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 dark:text-indigo-400',
    target: 'employees'
  }, {
    label: 'Bugungi darslar',
    value: `${todayLessons} ta`,
    sub: '4 ta o‘quv xonasida',
    icon: Calendar,
    color: 'text-sky-600 bg-sky-50 dark:bg-sky-950/60 dark:text-sky-400',
    target: 'schedule'
  }, {
    label: 'Davr tushumi',
    value: formatUZS(monthlyIncome),
    sub: 'Tasdiqlangan real to‘lovlar',
    icon: DollarSign,
    color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-400',
    target: 'finance'
  }, {
    label: 'Davr xarajati',
    value: formatUZS(monthlyExpense),
    sub: 'Tasdiqlangan chiqimlar',
    icon: Wallet,
    color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/60 dark:text-rose-400',
    target: 'finance'
  }, {
    label: 'Sof pul oqimi',
    value: formatUZS(netCashFlow),
    sub: 'Tushum − Xarajat (Cash flow)',
    icon: TrendingUp,
    color: netCashFlow >= 0 ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-400' : 'text-rose-600 bg-rose-50',
    target: 'finance'
  }, {
    label: 'Umumiy qarzdorlik',
    value: formatUZS(totalDebt),
    sub: `${debtorStudents.length} nafar qarzdor o‘quvchi`,
    icon: AlertTriangle,
    color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/60 dark:text-rose-400',
    target: 'finance'
  }, {
    label: 'O‘rtacha davomat',
    value: `${overallAttendance}%`,
    sub: 'Keldi + Kechikdi / Darslar',
    icon: CheckSquare,
    color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 dark:text-indigo-400',
    target: 'attendance'
  }];
  return React.createElement("div", {
    className: "space-y-6"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 shadow-sm"
  }, React.createElement("div", null, React.createElement("h2", {
    className: "text-lg font-bold text-slate-900 dark:text-white"
  }, "Boshqaruv va Tahlil Paneli"), React.createElement("p", {
    className: "text-xs text-slate-500 dark:text-slate-400"
  }, "Barcha ko\u2018rsatkichlar real vaqtda LocalStorage ma\u2019lumotlar bazasidan dinamik hisoblanadi")), React.createElement("div", {
    className: "flex flex-wrap items-center gap-1.5"
  }, [['today', 'Bugun'], ['week', 'Shu hafta'], ['month', 'Shu oy (Noyabr)'], ['prev_month', 'O‘tgan oy (Oktabr)'], ['year', 'Shu yil (2026)'], ['custom', 'Maxsus sana']].map(([key, label]) => React.createElement("button", {
    key: key,
    type: "button",
    onClick: () => setDateFilter(key),
    className: `px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${dateFilter === key ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 dark:bg-slate-700/70 text-slate-600 dark:text-slate-300 hover:bg-slate-200'}`
  }, label)), dateFilter === 'custom' && React.createElement("div", {
    className: "flex items-center gap-1.5 ml-2"
  }, React.createElement("input", {
    type: "date",
    value: customStart,
    onChange: e => setCustomStart(e.target.value),
    className: "px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  }), React.createElement("span", {
    className: "text-xs text-slate-400"
  }, "\u2014"), React.createElement("input", {
    type: "date",
    value: customEnd,
    onChange: e => setCustomEnd(e.target.value),
    className: "px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  })))), React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
  }, statCards.map((c, idx) => {
    const IconComp = c.icon;
    return React.createElement("div", {
      key: idx,
      onClick: () => onNavigate(c.target),
      className: "cursor-pointer bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-indigo-500 dark:hover:border-indigo-500 hover:shadow-md transition-all group"
    }, React.createElement("div", {
      className: "flex items-start justify-between gap-2"
    }, React.createElement("div", null, React.createElement("span", {
      className: "text-xs font-medium text-slate-500 dark:text-slate-400"
    }, c.label), React.createElement("div", {
      className: "text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-1 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors"
    }, c.value)), React.createElement("div", {
      className: `p-2.5 rounded-xl ${c.color}`
    }, IconComp ? React.createElement(IconComp, {
      className: "w-5 h-5"
    }) : null)), React.createElement("div", {
      className: "mt-2 flex items-center justify-between text-[11px] text-slate-400"
    }, React.createElement("span", null, c.sub), React.createElement(ArrowUpRight, {
      className: "w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-indigo-500"
    })));
  })), React.createElement("div", {
    className: "grid grid-cols-1 lg:grid-cols-2 gap-6"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "flex items-center justify-between mb-4"
  }, React.createElement("div", null, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "Daromad va Xarajatlar Dinamikasi (UZS)"), React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "Oylar kesimida real tushum va xarajatlar")), React.createElement(Badge, {
    variant: "primary"
  }, "Moliya")), React.createElement("div", {
    className: "relative h-64"
  }, React.createElement(ResponsiveContainer, {
    width: "100%",
    height: "100%"
  }, React.createElement(BarChart, {
    data: financeChartData
  }, React.createElement(CartesianGrid, {
    strokeDasharray: "3 3",
    stroke: "#94a3b8",
    opacity: 0.2
  }), React.createElement(XAxis, {
    dataKey: "name",
    tick: {
      fontSize: 11
    }
  }), React.createElement(YAxis, {
    tickFormatter: v => `${Math.round(v / 1000000)}M`,
    tick: {
      fontSize: 11
    }
  }), React.createElement(RechartsTooltip, {
    formatter: val => formatUZS(Number(val))
  }), React.createElement(Legend, {
    wrapperStyle: {
      fontSize: 12
    }
  }), React.createElement(Bar, {
    dataKey: "Tushum",
    fill: "#6366F1",
    radius: [6, 6, 0, 0]
  }), React.createElement(Bar, {
    dataKey: "Xarajat",
    fill: "#EF4444",
    radius: [6, 6, 0, 0]
  }))))), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "flex items-center justify-between mb-4"
  }, React.createElement("div", null, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "O\u2018quvchilar va Lidlar O\u2018sish Dinamikasi"), React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "Kontingent va murojaatlar o\u2018sishi")), React.createElement(Badge, {
    variant: "success"
  }, "O\u2018sish")), React.createElement("div", {
    className: "relative h-64"
  }, React.createElement(ResponsiveContainer, {
    width: "100%",
    height: "100%"
  }, React.createElement(LineChart, {
    data: studentGrowthData
  }, React.createElement(CartesianGrid, {
    strokeDasharray: "3 3",
    stroke: "#94a3b8",
    opacity: 0.2
  }), React.createElement(XAxis, {
    dataKey: "oy",
    tick: {
      fontSize: 11
    }
  }), React.createElement(YAxis, {
    tick: {
      fontSize: 11
    }
  }), React.createElement(RechartsTooltip, null), React.createElement(Legend, {
    wrapperStyle: {
      fontSize: 12
    }
  }), React.createElement(Line, {
    type: "monotone",
    dataKey: "Oquvchilar",
    stroke: "#10B981",
    strokeWidth: 3,
    dot: {
      r: 4
    }
  }), React.createElement(Line, {
    type: "monotone",
    dataKey: "Lidlar",
    stroke: "#6366F1",
    strokeWidth: 2.5,
    dot: {
      r: 4
    }
  }))))), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "flex items-center justify-between mb-4"
  }, React.createElement("div", null, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "Kurslar Bo\u2018yicha O\u2018quvchilar Taqsimoti"), React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "8 ta yo\u2018nalish kesimida ulushlar")), React.createElement(Badge, {
    variant: "info"
  }, "8 ta kurs")), React.createElement("div", {
    className: "relative h-64"
  }, React.createElement(ResponsiveContainer, {
    width: "100%",
    height: "100%"
  }, React.createElement(PieChart, null, React.createElement(Pie, {
    data: courseDistData,
    dataKey: "value",
    nameKey: "name",
    cx: "50%",
    cy: "50%",
    outerRadius: 85,
    label: true
  }, courseDistData.map((entry, index) => React.createElement(Cell, {
    key: `cell-${index}`,
    fill: entry.color
  }))), React.createElement(RechartsTooltip, null), React.createElement(Legend, {
    wrapperStyle: {
      fontSize: 11
    }
  }))))), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "flex items-center justify-between mb-4"
  }, React.createElement("div", null, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "Lidlar Voronkasi va Konversiya Bosqichlari"), React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "7 ta Kanban bosqichi bo\u2018yicha lidlar soni")), React.createElement(Badge, {
    variant: "warning"
  }, "CRM")), React.createElement("div", {
    className: "relative h-64"
  }, React.createElement(ResponsiveContainer, {
    width: "100%",
    height: "100%"
  }, React.createElement(BarChart, {
    data: leadFunnelData,
    layout: "vertical"
  }, React.createElement(CartesianGrid, {
    strokeDasharray: "3 3",
    stroke: "#94a3b8",
    opacity: 0.2
  }), React.createElement(XAxis, {
    type: "number",
    tick: {
      fontSize: 11
    }
  }), React.createElement(YAxis, {
    dataKey: "bosqich",
    type: "category",
    width: 115,
    tick: {
      fontSize: 10
    }
  }), React.createElement(RechartsTooltip, null), React.createElement(Bar, {
    dataKey: "soni",
    fill: "#4F46E5",
    radius: [0, 6, 6, 0]
  }))))), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "flex items-center justify-between mb-4"
  }, React.createElement("div", null, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "Davomat Dinamikasi (%)"), React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "Dars kunlari bo\u2018yicha o\u2018rtacha qatnashish foizi")), React.createElement(Badge, {
    variant: "success"
  }, overallAttendance, "%")), React.createElement("div", {
    className: "relative h-60"
  }, React.createElement(ResponsiveContainer, {
    width: "100%",
    height: "100%"
  }, React.createElement(AreaChart, {
    data: attendanceTrendData
  }, React.createElement(CartesianGrid, {
    strokeDasharray: "3 3",
    stroke: "#94a3b8",
    opacity: 0.2
  }), React.createElement(XAxis, {
    dataKey: "sana",
    tick: {
      fontSize: 11
    }
  }), React.createElement(YAxis, {
    domain: [0, 100],
    tick: {
      fontSize: 11
    }
  }), React.createElement(RechartsTooltip, null), React.createElement(Area, {
    type: "monotone",
    dataKey: "Davomat",
    stroke: "#10B981",
    fill: "#10B981",
    fillOpacity: 0.2
  }))))), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "flex items-center justify-between mb-4"
  }, React.createElement("div", null, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "Hisoblar (Invoices) To\u2018lov Holati"), React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "To\u2018langan, qisman, muddati o\u2018tgan va ortiqcha to\u2018lovlar")), React.createElement(Badge, {
    variant: "info"
  }, db.invoices.length, " ta hisob")), React.createElement("div", {
    className: "relative h-60"
  }, React.createElement(ResponsiveContainer, {
    width: "100%",
    height: "100%"
  }, React.createElement(PieChart, null, React.createElement(Pie, {
    data: paymentStatusData,
    dataKey: "value",
    nameKey: "name",
    cx: "50%",
    cy: "50%",
    innerRadius: 45,
    outerRadius: 78,
    label: true
  }, paymentStatusData.map((entry, idx) => React.createElement(Cell, {
    key: idx,
    fill: entry.color
  }))), React.createElement(RechartsTooltip, null), React.createElement(Legend, {
    wrapperStyle: {
      fontSize: 11
    }
  })))))), React.createElement("div", {
    className: "grid grid-cols-1 lg:grid-cols-3 gap-6"
  }, React.createElement("div", {
    className: "space-y-6"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "flex items-center justify-between mb-3"
  }, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "Bugungi va Yaqin Darslar"), React.createElement("button", {
    type: "button",
    onClick: () => onNavigate('schedule'),
    className: "text-xs text-indigo-600 font-semibold hover:underline"
  }, "Barchasi")), React.createElement("div", {
    className: "space-y-2.5"
  }, db.schedules.filter(s => s.status === 'Rejalashtirilgan').slice(0, 4).map(sch => {
    const grp = db.groups.find(g => g.id === sch.groupId);
    const rm = db.rooms.find(r => r.id === sch.roomId);
    return React.createElement("div", {
      key: sch.id,
      className: "p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-700 text-xs flex items-center justify-between"
    }, React.createElement("div", null, React.createElement("div", {
      className: "font-bold text-slate-800 dark:text-slate-200"
    }, grp?.name), React.createElement("div", {
      className: "text-slate-500"
    }, rm?.name, " \u2022 ", sch.startTime, "\u2013", sch.endTime)), React.createElement(Badge, {
      variant: "info"
    }, sch.date));
  }))), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "flex items-center justify-between mb-3"
  }, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "Yaqinlashayotgan Tug\u2018ilgan Kunlar"), React.createElement(Badge, {
    variant: "warning"
  }, "Tabrik")), React.createElement("div", {
    className: "space-y-2"
  }, db.students.slice(0, 4).map(st => React.createElement("div", {
    key: st.id,
    className: "flex items-center justify-between p-2.5 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/50 text-xs"
  }, React.createElement("div", null, React.createElement("div", {
    className: "font-bold text-slate-800 dark:text-slate-200"
  }, st.firstName, " ", st.lastName), React.createElement("div", {
    className: "text-slate-500"
  }, st.phone)), React.createElement(Badge, {
    variant: "warning"
  }, st.birthDate.slice(0, 5))))))), React.createElement("div", {
    className: "space-y-6"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "flex items-center justify-between mb-3"
  }, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "Oxirgi Qabul Qilingan To\u2018lovlar"), React.createElement("button", {
    type: "button",
    onClick: () => onNavigate('finance'),
    className: "text-xs text-indigo-600 font-semibold hover:underline"
  }, "Moliya")), React.createElement("div", {
    className: "space-y-2"
  }, db.payments.slice(-4).reverse().map(pay => {
    const st = db.students.find(s => s.id === pay.studentId);
    return React.createElement("div", {
      key: pay.id,
      className: "flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 text-xs"
    }, React.createElement("div", null, React.createElement("div", {
      className: "font-bold text-slate-800 dark:text-slate-200"
    }, st ? `${st.firstName} ${st.lastName}` : pay.studentId), React.createElement("div", {
      className: "text-slate-500"
    }, pay.date, " \u2022 ", pay.method)), React.createElement("span", {
      className: "font-bold text-emerald-600"
    }, "+", formatUZS(pay.amount)));
  }))), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "flex items-center justify-between mb-3"
  }, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "Qarzdor O\u2018quvchilar (", debtorStudents.length, ")"), React.createElement("button", {
    type: "button",
    onClick: () => onNavigate('finance'),
    className: "text-xs text-rose-600 font-semibold hover:underline"
  }, "Barchasi")), React.createElement("div", {
    className: "space-y-2"
  }, debtorStudents.slice(0, 4).map(d => React.createElement("div", {
    key: d.student.id,
    className: "flex items-center justify-between p-2.5 rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/50 dark:border-rose-900/40 text-xs"
  }, React.createElement("div", null, React.createElement("div", {
    className: "font-bold text-slate-800 dark:text-slate-200"
  }, d.student.firstName, " ", d.student.lastName), React.createElement("div", {
    className: "text-slate-500"
  }, d.student.phone)), React.createElement("span", {
    className: "font-bold text-rose-600"
  }, formatUZS(d.debt))))))), React.createElement("div", {
    className: "space-y-6"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "flex items-center justify-between mb-3"
  }, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "Yangi Murojaatlar (Lidlar)"), React.createElement("button", {
    type: "button",
    onClick: () => onNavigate('leads'),
    className: "text-xs text-indigo-600 font-semibold hover:underline"
  }, "Kanban")), React.createElement("div", {
    className: "space-y-2"
  }, db.leads.slice(0, 3).map(ld => React.createElement("div", {
    key: ld.id,
    className: "flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 text-xs"
  }, React.createElement("div", null, React.createElement("div", {
    className: "font-bold text-slate-800 dark:text-slate-200"
  }, ld.fullName), React.createElement("div", {
    className: "text-slate-500"
  }, ld.phone, " \u2022 ", ld.source)), React.createElement(Badge, {
    variant: getStatusVariant(ld.stage)
  }, ld.stage))))), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "flex items-center justify-between mb-3"
  }, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "Bajarilmagan Vazifalar & Audit"), React.createElement("button", {
    type: "button",
    onClick: () => onNavigate('tasks'),
    className: "text-xs text-indigo-600 font-semibold hover:underline"
  }, "Vazifalar")), React.createElement("div", {
    className: "space-y-2"
  }, db.tasks.filter(t => t.stage !== 'Bajarildi').slice(0, 3).map(tsk => React.createElement("div", {
    key: tsk.id,
    className: "flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-900/50 text-xs"
  }, React.createElement("span", {
    className: "font-medium text-slate-700 dark:text-slate-200 line-clamp-1"
  }, tsk.title), React.createElement(Badge, {
    variant: getStatusVariant(tsk.priority)
  }, tsk.deadline))), db.auditLogs.slice(-2).reverse().map(aud => React.createElement("div", {
    key: aud.id,
    className: "p-2 rounded-xl bg-indigo-50/40 dark:bg-indigo-950/30 text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between"
  }, React.createElement("span", null, React.createElement("strong", null, aud.userName), ": ", aud.newValue), React.createElement("span", {
    className: "text-slate-400"
  }, aud.timestamp.split(' ')[1]))))))));
};
const LeadsView = ({
  db,
  onUpdateDB,
  showToast
}) => {
  const [viewMode, setViewMode] = useState('kanban');
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [courseFilter, setCourseFilter] = useState('all');
  const [draggedLeadId, setDraggedLeadId] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState(null);
  const [selectedLead, setSelectedLead] = useState(null);
  const [convertModalLead, setConvertModalLead] = useState(null);
  const [convertGroupId, setConvertGroupId] = useState('grp_1');
  const [newNoteText, setNewNoteText] = useState('');
  const [newNoteType, setNewNoteType] = useState('qo‘ng‘iroq');
  const stages = ['Yangi murojaat', 'Bog‘lanildi', 'Qiziqmoqda', 'Sinov darsi', 'To‘lov kutilmoqda', 'O‘quvchiga aylandi', 'Rad etildi'];
  const sources = ['Instagram', 'Telegram', 'Facebook', 'Google', 'Tavsiya', 'Telefon', 'Ofisga tashrif', 'Boshqa'];
  const [form, setForm] = useState({
    fullName: '',
    phone: '+998 90 ',
    telegram: '@',
    interestedCourseId: db.courses[0]?.id || 'crs_1',
    source: 'Instagram',
    assignedAdminId: 'emp_adm1',
    inquiryDate: getTodayDDMMYYYY(),
    nextFollowUpDate: '02.12.2026',
    notes: '',
    stage: 'Yangi murojaat'
  });
  const filteredLeads = useMemo(() => {
    return db.leads.filter(l => {
      if (l.status === 'Arxivlangan') return false;
      if (sourceFilter !== 'all' && l.source !== sourceFilter) return false;
      if (courseFilter !== 'all' && l.interestedCourseId !== courseFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return l.fullName.toLowerCase().includes(q) || l.phone.toLowerCase().includes(q) || l.telegram.toLowerCase().includes(q);
      }
      return true;
    });
  }, [db.leads, sourceFilter, courseFilter, search]);
  const openAddModal = () => {
    setEditingLead(null);
    setForm({
      fullName: '',
      phone: '+998 90 ',
      telegram: '@',
      interestedCourseId: db.courses[0]?.id || 'crs_1',
      source: 'Instagram',
      assignedAdminId: 'emp_adm1',
      inquiryDate: getTodayDDMMYYYY(),
      nextFollowUpDate: '02.12.2026',
      notes: '',
      stage: 'Yangi murojaat'
    });
    setIsModalOpen(true);
  };
  const openEditModal = lead => {
    setEditingLead(lead);
    setForm({
      fullName: lead.fullName,
      phone: lead.phone,
      telegram: lead.telegram,
      interestedCourseId: lead.interestedCourseId,
      source: lead.source,
      assignedAdminId: lead.assignedAdminId,
      inquiryDate: lead.inquiryDate,
      nextFollowUpDate: lead.nextFollowUpDate,
      notes: lead.notes,
      stage: lead.stage
    });
    setIsModalOpen(true);
  };
  const handleSaveLead = e => {
    e.preventDefault();
    if (!form.fullName.trim()) {
      showToast('Ism va familiyani kiriting!', 'error');
      return;
    }
    if (!isValidUzbekPhone(form.phone)) {
      showToast('Telefon formati +998 XX XXX XX XX ko‘rinishida bo‘lishi shart!', 'error');
      return;
    }
    const now = getNowTimestamp();
    if (editingLead) {
      onUpdateDB(prev => ({
        ...prev,
        leads: prev.leads.map(l => l.id === editingLead.id ? {
          ...l,
          ...form,
          status: form.stage,
          updatedAt: now
        } : l)
      }), {
        action: 'UPDATE',
        module: 'Lidlar',
        objectId: editingLead.id,
        fields: 'fullName, stage, phone',
        oldVal: editingLead.stage,
        newVal: form.stage
      });
      showToast('Lid ma’lumotlari yangilandi!');
    } else {
      const dup = db.leads.find(l => l.phone === form.phone && l.status !== 'Arxivlangan');
      if (dup) {
        showToast(`Diqqat: Ushbu telefon raqami bilan "${dup.fullName}" nomli lid mavjud!`, 'error');
        return;
      }
      const newLead = {
        id: generateId('lead'),
        ...form,
        status: form.stage,
        history: [{
          id: generateId('ln'),
          date: now,
          author: 'Administrator',
          text: 'Lid ro‘yxatga olindi.',
          type: 'izoh'
        }],
        createdAt: getTodayDDMMYYYY(),
        updatedAt: now,
        createdBy: 'admin'
      };
      onUpdateDB(prev => ({
        ...prev,
        leads: [newLead, ...prev.leads]
      }), {
        action: 'CREATE',
        module: 'Lidlar',
        objectId: newLead.id,
        fields: 'fullName, phone',
        oldVal: '-',
        newVal: newLead.fullName
      });
      showToast('Yangi lid muvaffaqiyatli qo‘shildi!');
    }
    setIsModalOpen(false);
  };
  const handleStageChange = (leadId, newStage) => {
    const target = db.leads.find(l => l.id === leadId);
    if (!target || target.stage === newStage) return;
    if (newStage === 'O‘quvchiga aylandi' && !target.convertedStudentId) {
      setConvertModalLead(target);
      const matchingGrp = db.groups.find(g => g.courseId === target.interestedCourseId) || db.groups[0];
      setConvertGroupId(matchingGrp?.id || 'grp_1');
      return;
    }
    const now = getNowTimestamp();
    onUpdateDB(prev => ({
      ...prev,
      leads: prev.leads.map(l => l.id === leadId ? {
        ...l,
        stage: newStage,
        status: newStage,
        updatedAt: now,
        history: [...l.history, {
          id: generateId('ln'),
          date: now,
          author: 'Tizim',
          text: `Bosqich o‘zgardi: ${l.stage} → ${newStage}`,
          type: 'izoh'
        }]
      } : l)
    }), {
      action: 'UPDATE',
      module: 'Lidlar',
      objectId: leadId,
      fields: 'stage',
      oldVal: target.stage,
      newVal: newStage
    });
    showToast(`Lid bosqichi "${newStage}" ga o‘zgartirildi.`);
  };
  const handleConvertLeadToStudent = () => {
    if (!convertModalLead) return;
    if (convertModalLead.convertedStudentId) {
      showToast('Ushbu lid allaqachon o‘quvchiga aylantirilgan!', 'error');
      setConvertModalLead(null);
      return;
    }
    const existingStd = db.students.find(s => s.phone === convertModalLead.phone);
    if (existingStd) {
      showToast(`Bu telefon raqami bilan o‘quvchi (${existingStd.firstName} ${existingStd.lastName}) mavjud!`, 'error');
      return;
    }
    const grp = db.groups.find(g => g.id === convertGroupId) || db.groups[0];
    const crs = db.courses.find(c => c.id === grp.courseId) || db.courses[0];
    const parts = convertModalLead.fullName.trim().split(' ');
    const firstName = parts[0] || convertModalLead.fullName;
    const lastName = parts.slice(1).join(' ') || 'O‘quvchi';
    const newStdId = generateId('std');
    const now = getNowTimestamp();
    const today = getTodayDDMMYYYY();
    const newStudent = {
      id: newStdId,
      firstName,
      lastName,
      birthDate: '01.01.2005',
      gender: lastName.endsWith('va') ? 'Ayol' : 'Erkak',
      phone: convertModalLead.phone,
      telegram: convertModalLead.telegram,
      address: 'Toshkent sh.',
      courseId: crs.id,
      groupId: grp.id,
      enrolledDate: today,
      monthlyFee: crs.monthlyPrice,
      discountType: 'percent',
      discountValue: 0,
      notes: `Liddan konvertatsiya qilindi (${convertModalLead.source}). ${convertModalLead.notes}`,
      avatar: `${firstName[0] || 'O'}${lastName[0] || 'A'}`,
      status: 'Faol',
      convertedFromLeadId: convertModalLead.id,
      createdAt: today,
      updatedAt: now,
      createdBy: 'admin'
    };
    const newEnrollment = {
      id: generateId('enr'),
      studentId: newStdId,
      courseId: crs.id,
      groupId: grp.id,
      joinedDate: today,
      status: 'Faol',
      createdAt: today,
      updatedAt: now,
      createdBy: 'admin'
    };
    const newInvoice = {
      id: generateId('inv'),
      studentId: newStdId,
      courseId: crs.id,
      groupId: grp.id,
      period: '11.2026',
      baseAmount: crs.monthlyPrice,
      discountAmount: 0,
      finalAmount: crs.monthlyPrice,
      dueDate: '05.12.2026',
      notes: 'Konvertatsiya paytida yaratilgan boshlang‘ich hisob',
      status: 'Faol',
      createdAt: today,
      updatedAt: now,
      createdBy: 'admin'
    };
    onUpdateDB(prev => ({
      ...prev,
      students: [newStudent, ...prev.students],
      enrollments: [newEnrollment, ...prev.enrollments],
      invoices: [newInvoice, ...prev.invoices],
      groups: prev.groups.map(g => g.id === grp.id ? {
        ...g,
        studentIds: [...g.studentIds, newStdId]
      } : g),
      leads: prev.leads.map(l => l.id === convertModalLead.id ? {
        ...l,
        stage: 'O‘quvchiga aylandi',
        status: 'O‘quvchiga aylandi',
        convertedStudentId: newStdId,
        updatedAt: now,
        history: [...l.history, {
          id: generateId('ln'),
          date: now,
          author: 'Administrator',
          text: `O‘quvchiga aylantirildi va ${grp.name} guruhiga biriktirildi.`,
          type: 'izoh'
        }]
      } : l)
    }), {
      action: 'CREATE',
      module: 'O‘quvchilar (Konvertatsiya)',
      objectId: newStdId,
      fields: 'Lead -> Student',
      oldVal: convertModalLead.id,
      newVal: `${newStudent.firstName} ${newStudent.lastName} (${grp.name})`
    });
    showToast(`${newStudent.firstName} ${newStudent.lastName} o‘quvchiga aylantirildi va ${grp.name} guruhiga qo‘shildi!`);
    setConvertModalLead(null);
  };
  const handleAddLeadNote = () => {
    if (!selectedLead || !newNoteText.trim()) return;
    const now = getNowTimestamp();
    const note = {
      id: generateId('ln'),
      date: now,
      author: 'Administrator',
      text: newNoteText.trim(),
      type: newNoteType
    };
    onUpdateDB(prev => ({
      ...prev,
      leads: prev.leads.map(l => l.id === selectedLead.id ? {
        ...l,
        history: [...l.history, note],
        updatedAt: now
      } : l)
    }));
    setSelectedLead(prev => prev ? {
      ...prev,
      history: [...prev.history, note]
    } : null);
    setNewNoteText('');
    showToast('Aloqa tarixi va eslatma saqlandi!');
  };
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", {
    className: "flex flex-wrap items-center gap-2"
  }, React.createElement("div", {
    className: "relative"
  }, React.createElement(Search, {
    className: "w-4 h-4 text-slate-400 absolute left-3 top-2.5"
  }), React.createElement("input", {
    type: "text",
    value: search,
    onChange: e => setSearch(e.target.value),
    placeholder: "Ism, telefon yoki Telegram...",
    className: "pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs w-56"
  })), React.createElement("select", {
    value: courseFilter,
    onChange: e => setCourseFilter(e.target.value),
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  }, React.createElement("option", {
    value: "all"
  }, "Barcha kurslar"), db.courses.map(c => React.createElement("option", {
    key: c.id,
    value: c.id
  }, c.name))), React.createElement("select", {
    value: sourceFilter,
    onChange: e => setSourceFilter(e.target.value),
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  }, React.createElement("option", {
    value: "all"
  }, "Barcha manbalar"), sources.map(s => React.createElement("option", {
    key: s,
    value: s
  }, s)))), React.createElement("div", {
    className: "flex items-center gap-2"
  }, React.createElement("div", {
    className: "inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setViewMode('kanban'),
    className: `px-3 py-1.5 rounded-lg text-xs font-semibold ${viewMode === 'kanban' ? 'bg-white dark:bg-slate-800 shadow-sm text-indigo-600' : 'text-slate-500'}`
  }, "Kanban"), React.createElement("button", {
    type: "button",
    onClick: () => setViewMode('table'),
    className: `px-3 py-1.5 rounded-lg text-xs font-semibold ${viewMode === 'table' ? 'bg-white dark:bg-slate-800 shadow-sm text-indigo-600' : 'text-slate-500'}`
  }, "Jadval (", filteredLeads.length, ")")), React.createElement("button", {
    type: "button",
    onClick: openAddModal,
    className: "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm"
  }, React.createElement(Plus, {
    className: "w-4 h-4"
  }), " Yangi lid qo\u2018shish"))), viewMode === 'kanban' ? React.createElement("div", {
    className: "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3 overflow-x-auto pb-2"
  }, stages.map(stage => {
    const stageLeads = filteredLeads.filter(l => l.stage === stage);
    return React.createElement("div", {
      key: stage,
      onDragOver: e => e.preventDefault(),
      onDrop: () => {
        if (draggedLeadId) {
          handleStageChange(draggedLeadId, stage);
          setDraggedLeadId(null);
        }
      },
      className: "bg-slate-100/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 flex flex-col min-h-[420px]"
    }, React.createElement("div", {
      className: "flex items-center justify-between mb-3 px-1"
    }, React.createElement("span", {
      className: "text-xs font-bold text-slate-700 dark:text-slate-200 truncate"
    }, stage), React.createElement(Badge, {
      variant: getStatusVariant(stage)
    }, stageLeads.length)), React.createElement("div", {
      className: "space-y-2.5 flex-1"
    }, stageLeads.map(lead => {
      const crs = db.courses.find(c => c.id === lead.interestedCourseId);
      return React.createElement("div", {
        key: lead.id,
        draggable: true,
        onDragStart: () => setDraggedLeadId(lead.id),
        className: "bg-white dark:bg-slate-800 p-3 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm hover:border-indigo-400 transition-all cursor-grab active:cursor-grabbing space-y-2"
      }, React.createElement("div", {
        className: "flex items-start justify-between gap-1"
      }, React.createElement("button", {
        type: "button",
        onClick: () => setSelectedLead(lead),
        className: "text-left font-bold text-xs text-slate-900 dark:text-white hover:text-indigo-600"
      }, lead.fullName), React.createElement("span", {
        className: "text-[10px] px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
      }, lead.source)), React.createElement("div", {
        className: "text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5"
      }, React.createElement("div", null, lead.phone), React.createElement("div", {
        className: "text-indigo-600 dark:text-indigo-400 font-medium truncate"
      }, crs?.name), React.createElement("div", null, "Aloqa: ", lead.nextFollowUpDate)), React.createElement("div", {
        className: "pt-2 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between gap-1"
      }, React.createElement("select", {
        value: lead.stage,
        onChange: e => handleStageChange(lead.id, e.target.value),
        className: "text-[10px] px-1.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 max-w-[110px]"
      }, stages.map(s => React.createElement("option", {
        key: s,
        value: s
      }, s))), React.createElement("div", {
        className: "flex items-center gap-1"
      }, React.createElement("button", {
        type: "button",
        onClick: () => setSelectedLead(lead),
        title: "Tarix va izohlar",
        className: "p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500"
      }, React.createElement(Eye, {
        className: "w-3.5 h-3.5"
      })), !lead.convertedStudentId && React.createElement("button", {
        type: "button",
        onClick: () => {
          setConvertModalLead(lead);
          const matchingGrp = db.groups.find(g => g.courseId === lead.interestedCourseId) || db.groups[0];
          setConvertGroupId(matchingGrp?.id || 'grp_1');
        },
        title: "O\u2018quvchiga aylantirish",
        className: "p-1 rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-400"
      }, React.createElement(UserPlus, {
        className: "w-3.5 h-3.5"
      })))));
    })));
  })) : React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
  }, React.createElement("div", {
    className: "overflow-x-auto"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700"
  }, React.createElement("tr", null, React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Ism va familiya"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Telefon & Telegram"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Qiziqqan kursi"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Manba"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Murojaat / Keyingi aloqa"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Bosqich"), React.createElement("th", {
    className: "px-4 py-3 font-semibold text-right"
  }, "Amallar"))), React.createElement("tbody", {
    className: "divide-y divide-slate-200 dark:divide-slate-700"
  }, filteredLeads.map(lead => {
    const crs = db.courses.find(c => c.id === lead.interestedCourseId);
    return React.createElement("tr", {
      key: lead.id,
      className: "hover:bg-slate-50/80 dark:hover:bg-slate-700/40"
    }, React.createElement("td", {
      className: "px-4 py-3 font-bold text-slate-900 dark:text-white"
    }, lead.fullName), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("div", null, lead.phone), React.createElement("div", {
      className: "text-indigo-500"
    }, lead.telegram)), React.createElement("td", {
      className: "px-4 py-3 font-medium"
    }, crs?.name), React.createElement("td", {
      className: "px-4 py-3"
    }, lead.source), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("div", null, lead.inquiryDate), React.createElement("div", {
      className: "text-slate-400"
    }, "Aloqa: ", lead.nextFollowUpDate)), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement(Badge, {
      variant: getStatusVariant(lead.stage)
    }, lead.stage)), React.createElement("td", {
      className: "px-4 py-3 text-right space-x-1"
    }, React.createElement("button", {
      type: "button",
      onClick: () => setSelectedLead(lead),
      className: "px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
    }, "Tarix"), React.createElement("button", {
      type: "button",
      onClick: () => openEditModal(lead),
      className: "px-2 py-1 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300"
    }, "Tahrir"), !lead.convertedStudentId && React.createElement("button", {
      type: "button",
      onClick: () => {
        setConvertModalLead(lead);
        const matchingGrp = db.groups.find(g => g.courseId === lead.interestedCourseId) || db.groups[0];
        setConvertGroupId(matchingGrp?.id || 'grp_1');
      },
      className: "px-2 py-1 rounded-lg bg-emerald-600 text-white font-semibold"
    }, "O\u2018quvchiga aylantirish")));
  }))))), React.createElement(Modal, {
    isOpen: isModalOpen,
    onClose: () => setIsModalOpen(false),
    title: editingLead ? 'Lidni tahrirlash' : 'Yangi lid qo‘shish'
  }, React.createElement("form", {
    onSubmit: handleSaveLead,
    className: "space-y-4 text-xs"
  }, React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 gap-4"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Ism va familiya *"), React.createElement("input", {
    type: "text",
    required: true,
    value: form.fullName,
    onChange: e => setForm({
      ...form,
      fullName: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900",
    placeholder: "Masalan: Sardorbek Valiyev"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Telefon raqami (+998 XX XXX XX XX) *"), React.createElement("input", {
    type: "text",
    required: true,
    value: form.phone,
    onChange: e => setForm({
      ...form,
      phone: formatPhoneInput(e.target.value)
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Telegram username"), React.createElement("input", {
    type: "text",
    value: form.telegram,
    onChange: e => setForm({
      ...form,
      telegram: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Qiziqqan kursi *"), React.createElement("select", {
    value: form.interestedCourseId,
    onChange: e => setForm({
      ...form,
      interestedCourseId: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.courses.map(c => React.createElement("option", {
    key: c.id,
    value: c.id
  }, c.name)))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Reklama manbasi"), React.createElement("select", {
    value: form.source,
    onChange: e => setForm({
      ...form,
      source: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, sources.map(s => React.createElement("option", {
    key: s,
    value: s
  }, s)))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Kanban bosqichi"), React.createElement("select", {
    value: form.stage,
    onChange: e => setForm({
      ...form,
      stage: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, stages.map(s => React.createElement("option", {
    key: s,
    value: s
  }, s)))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Keyingi bog\u2018lanish sanasi"), React.createElement("input", {
    type: "text",
    value: form.nextFollowUpDate,
    onChange: e => setForm({
      ...form,
      nextFollowUpDate: e.target.value
    }),
    placeholder: "DD.MM.YYYY",
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Mas\u2019ul administrator"), React.createElement("select", {
    value: form.assignedAdminId,
    onChange: e => setForm({
      ...form,
      assignedAdminId: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.employees.filter(e => e.role === 'admin').map(a => React.createElement("option", {
    key: a.id,
    value: a.id
  }, a.fullName))))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Qo\u2018shimcha izoh"), React.createElement("textarea", {
    rows: 2,
    value: form.notes,
    onChange: e => setForm({
      ...form,
      notes: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsModalOpen(false),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "submit",
    className: "px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold"
  }, "Saqlash")))), React.createElement(Modal, {
    isOpen: !!selectedLead,
    onClose: () => setSelectedLead(null),
    title: `Lid tafsilotlari: ${selectedLead?.fullName}`
  }, selectedLead && React.createElement("div", {
    className: "space-y-4 text-xs"
  }, React.createElement("div", {
    className: "grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", null, React.createElement("span", {
    className: "text-slate-400"
  }, "Telefon:"), " ", React.createElement("strong", null, selectedLead.phone)), React.createElement("div", null, React.createElement("span", {
    className: "text-slate-400"
  }, "Telegram:"), " ", React.createElement("strong", null, selectedLead.telegram)), React.createElement("div", null, React.createElement("span", {
    className: "text-slate-400"
  }, "Manba:"), " ", React.createElement("strong", null, selectedLead.source)), React.createElement("div", null, React.createElement("span", {
    className: "text-slate-400"
  }, "Bosqich:"), " ", React.createElement(Badge, {
    variant: getStatusVariant(selectedLead.stage)
  }, selectedLead.stage))), React.createElement("div", null, React.createElement("h4", {
    className: "font-bold text-slate-800 dark:text-slate-200 mb-2"
  }, "Bog\u2018lanish va Izohlar Tarixi"), React.createElement("div", {
    className: "space-y-2 max-h-48 overflow-y-auto pr-1"
  }, selectedLead.history.map(h => React.createElement("div", {
    key: h.id,
    className: "p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700"
  }, React.createElement("div", {
    className: "flex justify-between text-[11px] text-slate-400"
  }, React.createElement("span", {
    className: "font-semibold text-indigo-600 uppercase"
  }, h.type, " \u2022 ", h.author), React.createElement("span", null, h.date)), React.createElement("p", {
    className: "mt-1 text-slate-700 dark:text-slate-200"
  }, h.text))))), React.createElement("div", {
    className: "p-3 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2"
  }, React.createElement("div", {
    className: "font-semibold"
  }, "Yangi aloqa yozuvi yoki eslatma qo\u2018shish"), React.createElement("div", {
    className: "flex gap-2"
  }, React.createElement("select", {
    value: newNoteType,
    onChange: e => setNewNoteType(e.target.value),
    className: "px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "qo\u2018ng\u2018iroq"
  }, "Qo\u2018ng\u2018iroq"), React.createElement("option", {
    value: "izoh"
  }, "Izoh"), React.createElement("option", {
    value: "eslatma"
  }, "Eslatma")), React.createElement("input", {
    type: "text",
    value: newNoteText,
    onChange: e => setNewNoteText(e.target.value),
    placeholder: "Suhbat natijasi yoki eslatma matni...",
    className: "flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }), React.createElement("button", {
    type: "button",
    onClick: handleAddLeadNote,
    className: "px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold"
  }, "Qo\u2018shish"))))), React.createElement(Modal, {
    isOpen: !!convertModalLead,
    onClose: () => setConvertModalLead(null),
    title: "Lidni O\u2018quvchiga Aylantirish (Konvertatsiya)",
    maxWidth: "max-w-md"
  }, convertModalLead && React.createElement("div", {
    className: "space-y-4 text-xs"
  }, React.createElement("div", {
    className: "p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
  }, React.createElement("strong", null, convertModalLead.fullName), " (", convertModalLead.phone, ") ma\u2019lumotlari avtomatik tarzda O\u2018quvchilar bazasiga o\u2018tkaziladi, guruhga biriktiriladi va boshlang\u2018ich to\u2018lov hisobi (invoice) shakllantiriladi."), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1.5"
  }, "Qaysi guruhga biriktirilsin?"), React.createElement("select", {
    value: convertGroupId,
    onChange: e => setConvertGroupId(e.target.value),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.groups.map(g => {
    const crs = db.courses.find(c => c.id === g.courseId);
    return React.createElement("option", {
      key: g.id,
      value: g.id
    }, g.name, " \u2014 ", crs?.name, " (", g.studentIds.length, "/", g.maxCapacity, " o\u2018quvchi)");
  }))), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setConvertModalLead(null),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "button",
    onClick: handleConvertLeadToStudent,
    className: "px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
  }, "Tasdiqlash va O\u2018quvchi yaratish")))));
};
const StudentsView = ({
  db,
  currentUser,
  onUpdateDB,
  showToast,
  onOpenPdf,
  onNavigate
}) => {
  const [viewMode, setViewMode] = useState('table');
  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [selectedStudentId, setSelectedStudentId] = useState(null);
  const [profileTab, setProfileTab] = useState('info');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [archiveConfirmStudent, setArchiveConfirmStudent] = useState(null);
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    birthDate: '15.05.2005',
    gender: 'Erkak',
    phone: '+998 90 ',
    parentPhone: '+998 93 ',
    telegram: '@',
    address: 'Toshkent sh., Yunusobod tumani',
    courseId: db.courses[0]?.id || 'crs_1',
    groupId: db.groups[0]?.id || 'grp_1',
    enrolledDate: getTodayDDMMYYYY(),
    monthlyFee: 1200000,
    discountType: 'percent',
    discountValue: 0,
    notes: '',
    status: 'Faol'
  });
  const ratings = useMemo(() => calculateAllStudentRatings(db), [db]);
  const filteredStudents = useMemo(() => {
    return db.students.filter(s => {
      if (statusFilter === 'all' && s.status === 'Arxivlangan') return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (courseFilter !== 'all' && s.courseId !== courseFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const full = `${s.firstName} ${s.lastName}`.toLowerCase();
        return full.includes(q) || s.phone.toLowerCase().includes(q) || s.id.toLowerCase().includes(q) || s.telegram.toLowerCase().includes(q);
      }
      return true;
    });
  }, [db.students, statusFilter, courseFilter, search]);
  const paginatedStudents = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredStudents.slice(start, start + pageSize);
  }, [filteredStudents, page]);
  const openAdd = () => {
    setEditingStudent(null);
    const defaultGrp = db.groups[0];
    const defaultCrs = db.courses.find(c => c.id === defaultGrp?.courseId) || db.courses[0];
    setForm({
      firstName: '',
      lastName: '',
      birthDate: '15.05.2005',
      gender: 'Erkak',
      phone: '+998 90 ',
      parentPhone: '+998 93 ',
      telegram: '@',
      address: 'Toshkent sh.',
      courseId: defaultCrs.id,
      groupId: defaultGrp.id,
      enrolledDate: getTodayDDMMYYYY(),
      monthlyFee: defaultCrs.monthlyPrice,
      discountType: 'percent',
      discountValue: 0,
      notes: '',
      status: 'Faol'
    });
    setIsModalOpen(true);
  };
  const openEdit = std => {
    setEditingStudent(std);
    setForm({
      firstName: std.firstName,
      lastName: std.lastName,
      birthDate: std.birthDate,
      gender: std.gender || 'Erkak',
      phone: std.phone,
      parentPhone: std.parentPhone || '+998 93 ',
      telegram: std.telegram,
      address: std.address || '',
      courseId: std.courseId,
      groupId: std.groupId,
      enrolledDate: std.enrolledDate,
      monthlyFee: std.monthlyFee,
      discountType: std.discountType,
      discountValue: std.discountValue,
      notes: std.notes,
      status: std.status
    });
    setIsModalOpen(true);
  };
  const handleSaveStudent = e => {
    e.preventDefault();
    if (!form.firstName.trim() || !form.lastName.trim()) {
      showToast('Ism va familiyani to‘liq kiriting!', 'error');
      return;
    }
    if (!isValidUzbekPhone(form.phone)) {
      showToast('Telefon raqami +998 XX XXX XX XX formatida bo‘lishi shart!', 'error');
      return;
    }
    if (form.monthlyFee < 0 || form.discountValue < 0) {
      showToast('To‘lov yoki chegirma manfiy bo‘lishi mumkin emas!', 'error');
      return;
    }
    if (form.discountType === 'percent' && form.discountValue > db.settings.maxDiscountPercent) {
      showToast(`Chegirma miqdori maksimal ${db.settings.maxDiscountPercent}% dan oshmasligi kerak!`, 'error');
      return;
    }
    const now = getNowTimestamp();
    if (editingStudent) {
      const oldGroupId = editingStudent.groupId;
      const newGroupId = form.groupId;
      onUpdateDB(prev => {
        let updatedGroups = prev.groups;
        let updatedEnrollments = prev.enrollments;
        if (oldGroupId !== newGroupId) {
          updatedGroups = prev.groups.map(g => {
            if (g.id === oldGroupId) return {
              ...g,
              studentIds: g.studentIds.filter(id => id !== editingStudent.id)
            };
            if (g.id === newGroupId && !g.studentIds.includes(editingStudent.id)) return {
              ...g,
              studentIds: [...g.studentIds, editingStudent.id]
            };
            return g;
          });
          updatedEnrollments = [...prev.enrollments.map(en => en.studentId === editingStudent.id && en.groupId === oldGroupId ? {
            ...en,
            status: 'O‘tkazilgan',
            leftDate: getTodayDDMMYYYY()
          } : en), {
            id: generateId('enr'),
            studentId: editingStudent.id,
            courseId: form.courseId,
            groupId: newGroupId,
            joinedDate: getTodayDDMMYYYY(),
            status: 'Faol',
            createdAt: getTodayDDMMYYYY(),
            updatedAt: now,
            createdBy: currentUser.username
          }];
        }
        return {
          ...prev,
          groups: updatedGroups,
          enrollments: updatedEnrollments,
          students: prev.students.map(s => s.id === editingStudent.id ? {
            ...s,
            ...form,
            avatar: `${form.firstName[0]}${form.lastName[0]}`,
            updatedAt: now
          } : s)
        };
      }, {
        action: 'UPDATE',
        module: 'O‘quvchilar',
        objectId: editingStudent.id,
        fields: 'groupId, status, discount',
        oldVal: editingStudent.groupId,
        newVal: form.groupId
      });
      showToast('O‘quvchi ma’lumotlari yangilandi!');
    } else {
      const newId = generateId('std');
      const newStd = {
        id: newId,
        ...form,
        avatar: `${form.firstName[0]}${form.lastName[0]}`,
        createdAt: getTodayDDMMYYYY(),
        updatedAt: now,
        createdBy: currentUser.username
      };
      const base = form.monthlyFee;
      const disc = form.discountType === 'percent' ? Math.round(base * form.discountValue / 100) : form.discountValue;
      const newInv = {
        id: generateId('inv'),
        studentId: newId,
        courseId: form.courseId,
        groupId: form.groupId,
        period: '11.2026',
        baseAmount: base,
        discountAmount: disc,
        finalAmount: Math.max(0, base - disc),
        dueDate: '05.12.2026',
        notes: 'Qabul paytida yaratilgan hisob',
        status: 'Faol',
        createdAt: getTodayDDMMYYYY(),
        updatedAt: now,
        createdBy: currentUser.username
      };
      onUpdateDB(prev => ({
        ...prev,
        students: [newStd, ...prev.students],
        groups: prev.groups.map(g => g.id === form.groupId ? {
          ...g,
          studentIds: [...g.studentIds, newId]
        } : g),
        enrollments: [{
          id: generateId('enr'),
          studentId: newId,
          courseId: form.courseId,
          groupId: form.groupId,
          joinedDate: form.enrolledDate,
          status: 'Faol',
          createdAt: getTodayDDMMYYYY(),
          updatedAt: now,
          createdBy: currentUser.username
        }, ...prev.enrollments],
        invoices: [newInv, ...prev.invoices]
      }), {
        action: 'CREATE',
        module: 'O‘quvchilar',
        objectId: newId,
        fields: 'firstName, lastName, groupId',
        oldVal: '-',
        newVal: `${newStd.firstName} ${newStd.lastName}`
      });
      showToast('Yangi o‘quvchi qo‘shildi va guruhga biriktirildi!');
    }
    setIsModalOpen(false);
  };
  const handleArchiveStudent = std => {
    const now = getNowTimestamp();
    onUpdateDB(prev => ({
      ...prev,
      students: prev.students.map(s => s.id === std.id ? {
        ...s,
        status: 'Arxivlangan',
        updatedAt: now
      } : s)
    }), {
      action: 'ARCHIVE',
      module: 'O‘quvchilar',
      objectId: std.id,
      fields: 'status',
      oldVal: std.status,
      newVal: 'Arxivlangan'
    });
    showToast(`${std.firstName} ${std.lastName} moliyaviy va ta’lim tarixini saqlagan holda arxivlandi.`, 'info');
  };
  const handleExportStudentsExcel = () => {
    const headers = ['ID', 'Ism va Familiya', 'Telefon', 'Kurs', 'Guruh', 'Oylik to‘lov', 'Qarzdorlik', 'Holati'];
    const rows = filteredStudents.map(s => {
      const crs = db.courses.find(c => c.id === s.courseId);
      const grp = db.groups.find(g => g.id === s.groupId);
      const fin = calculateStudentFinancials(s.id, db.invoices, db.payments);
      return [s.id, `${s.firstName} ${s.lastName}`, s.phone, crs?.name || '', grp?.name || '', s.monthlyFee, fin.totalDebt, s.status];
    });
    exportToExcelXML('oquvchilar_royxati_2026.xls', 'Oquvchilar', headers, rows);
    showToast('O‘quvchilar ro‘yxati Excel (.xls) formatida yuklab olindi!');
  };
  const selectedStudent = useMemo(() => db.students.find(s => s.id === selectedStudentId) || null, [db.students, selectedStudentId]);
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", {
    className: "flex flex-wrap items-center gap-2"
  }, React.createElement("div", {
    className: "relative"
  }, React.createElement(Search, {
    className: "w-4 h-4 text-slate-400 absolute left-3 top-2.5"
  }), React.createElement("input", {
    type: "text",
    value: search,
    onChange: e => {
      setSearch(e.target.value);
      setPage(1);
    },
    placeholder: "Ism, telefon, ID bo\u2018yicha qidirish...",
    className: "pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs w-60"
  })), React.createElement("select", {
    value: courseFilter,
    onChange: e => {
      setCourseFilter(e.target.value);
      setPage(1);
    },
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  }, React.createElement("option", {
    value: "all"
  }, "Barcha kurslar"), db.courses.map(c => React.createElement("option", {
    key: c.id,
    value: c.id
  }, c.name))), React.createElement("select", {
    value: statusFilter,
    onChange: e => {
      setStatusFilter(e.target.value);
      setPage(1);
    },
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  }, React.createElement("option", {
    value: "all"
  }, "Faol va bitirganlar"), React.createElement("option", {
    value: "Faol"
  }, "Faol"), React.createElement("option", {
    value: "Vaqtincha to\u2018xtatgan"
  }, "Vaqtincha to\u2018xtatgan"), React.createElement("option", {
    value: "Kursni tugatgan"
  }, "Kursni tugatgan"), React.createElement("option", {
    value: "Tark etgan"
  }, "Tark etgan"), React.createElement("option", {
    value: "Arxivlangan"
  }, "Arxivlangan"))), React.createElement("div", {
    className: "flex flex-wrap items-center gap-2"
  }, React.createElement("div", {
    className: "inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setViewMode('table'),
    className: `px-3 py-1.5 rounded-lg text-xs font-semibold ${viewMode === 'table' ? 'bg-white dark:bg-slate-800 shadow-sm text-indigo-600' : 'text-slate-500'}`
  }, "Jadval"), React.createElement("button", {
    type: "button",
    onClick: () => setViewMode('cards'),
    className: `px-3 py-1.5 rounded-lg text-xs font-semibold ${viewMode === 'cards' ? 'bg-white dark:bg-slate-800 shadow-sm text-indigo-600' : 'text-slate-500'}`
  }, "Kartochkalar")), React.createElement("button", {
    type: "button",
    onClick: handleExportStudentsExcel,
    className: "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
  }, React.createElement(FileSpreadsheet, {
    className: "w-4 h-4 text-emerald-600"
  }), " Excel eksport"), React.createElement("button", {
    type: "button",
    onClick: openAdd,
    className: "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm"
  }, React.createElement(Plus, {
    className: "w-4 h-4"
  }), " O\u2018quvchi qo\u2018shish"))), viewMode === 'table' ? React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
  }, React.createElement("div", {
    className: "overflow-x-auto"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
  }, React.createElement("tr", null, React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "O\u2018quvchi"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Telefon & Telegram"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Kurs va Guruh"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Reyting / Davomat"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Balans / Qarzdorlik"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Holati"), React.createElement("th", {
    className: "px-4 py-3 font-semibold text-right"
  }, "Amallar"))), React.createElement("tbody", {
    className: "divide-y divide-slate-200 dark:divide-slate-700"
  }, paginatedStudents.map(std => {
    const crs = db.courses.find(c => c.id === std.courseId);
    const grp = db.groups.find(g => g.id === std.groupId);
    const fin = calculateStudentFinancials(std.id, db.invoices, db.payments);
    const rt = ratings.find(r => r.student.id === std.id);
    return React.createElement("tr", {
      key: std.id,
      className: "hover:bg-slate-50/80 dark:hover:bg-slate-700/40"
    }, React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("div", {
      className: "flex items-center gap-2.5"
    }, React.createElement("div", {
      className: "w-8 h-8 rounded-xl bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-bold flex items-center justify-center text-xs"
    }, std.avatar), React.createElement("div", null, React.createElement("button", {
      type: "button",
      onClick: () => {
        setSelectedStudentId(std.id);
        setProfileTab('info');
      },
      className: "font-bold text-slate-900 dark:text-white hover:text-indigo-600 text-left"
    }, std.firstName, " ", std.lastName), React.createElement("div", {
      className: "text-[11px] text-slate-400"
    }, "ID: ", std.id)))), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("div", null, std.phone), React.createElement("div", {
      className: "text-indigo-500"
    }, std.telegram)), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("div", {
      className: "font-semibold text-slate-800 dark:text-slate-200"
    }, grp?.name), React.createElement("div", {
      className: "text-slate-400"
    }, crs?.name)), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("div", {
      className: "font-bold text-indigo-600 dark:text-indigo-400"
    }, rt?.totalRating || 0, " ball (#", rt?.rank || '-', ")"), React.createElement("div", {
      className: "text-slate-400"
    }, "Davomat: ", rt?.attendancePercent || 0, "%")), React.createElement("td", {
      className: "px-4 py-3"
    }, fin.totalDebt > 0 ? React.createElement("span", {
      className: "font-bold text-rose-600"
    }, "Qarz: ", formatUZS(fin.totalDebt)) : React.createElement("span", {
      className: "font-bold text-emerald-600"
    }, "To\u2018langan"), std.discountValue > 0 && React.createElement("div", {
      className: "text-[10px] text-amber-600"
    }, "Chegirma: ", std.discountType === 'percent' ? `${std.discountValue}%` : formatUZS(std.discountValue))), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement(Badge, {
      variant: getStatusVariant(std.status)
    }, std.status)), React.createElement("td", {
      className: "px-4 py-3 text-right space-x-1"
    }, React.createElement("button", {
      type: "button",
      onClick: () => {
        setSelectedStudentId(std.id);
        setProfileTab('info');
      },
      className: "px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300 font-semibold"
    }, "Profil (9 tab)"), React.createElement("button", {
      type: "button",
      onClick: () => openEdit(std),
      className: "p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500",
      title: "Tahrirlash"
    }, React.createElement(Edit, {
      className: "w-3.5 h-3.5"
    })), std.status !== 'Arxivlangan' && React.createElement("button", {
      type: "button",
      onClick: () => setArchiveConfirmStudent(std),
      className: "p-1.5 rounded-lg hover:bg-rose-50 text-rose-500",
      title: "Arxivlash"
    }, React.createElement(Trash2, {
      className: "w-3.5 h-3.5"
    }))));
  })))), React.createElement(Pagination, {
    currentPage: page,
    totalItems: filteredStudents.length,
    pageSize: pageSize,
    onPageChange: setPage
  })) : React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
  }, paginatedStudents.map(std => {
    const crs = db.courses.find(c => c.id === std.courseId);
    const grp = db.groups.find(g => g.id === std.groupId);
    const fin = calculateStudentFinancials(std.id, db.invoices, db.payments);
    const rt = ratings.find(r => r.student.id === std.id);
    return React.createElement("div", {
      key: std.id,
      className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-indigo-400 transition-all space-y-3"
    }, React.createElement("div", {
      className: "flex items-start justify-between"
    }, React.createElement("div", {
      className: "flex items-center gap-2.5"
    }, React.createElement("div", {
      className: "w-10 h-10 rounded-xl bg-indigo-600 text-white font-bold flex items-center justify-center text-sm"
    }, std.avatar), React.createElement("div", null, React.createElement("div", {
      className: "font-bold text-sm text-slate-900 dark:text-white"
    }, std.firstName, " ", std.lastName), React.createElement("div", {
      className: "text-xs text-slate-400"
    }, std.phone))), React.createElement(Badge, {
      variant: getStatusVariant(std.status)
    }, std.status)), React.createElement("div", {
      className: "text-xs space-y-1 pt-2 border-t border-slate-100 dark:border-slate-700"
    }, React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Kurs:"), " ", React.createElement("span", {
      className: "font-medium"
    }, crs?.name)), React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Guruh:"), " ", React.createElement("span", {
      className: "font-semibold text-indigo-600"
    }, grp?.name)), React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Reyting:"), " ", React.createElement("span", {
      className: "font-bold"
    }, rt?.totalRating || 0, " ball (#", rt?.rank || '-', ")")), React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Qarzdorlik:"), " ", React.createElement("span", {
      className: fin.totalDebt > 0 ? 'text-rose-600 font-bold' : 'text-emerald-600 font-bold'
    }, formatUZS(fin.totalDebt)))), React.createElement("div", {
      className: "flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-700"
    }, React.createElement("button", {
      type: "button",
      onClick: () => {
        setSelectedStudentId(std.id);
        setProfileTab('info');
      },
      className: "text-xs font-semibold text-indigo-600 hover:underline"
    }, "To\u2018liq profilni ochish \u2192"), React.createElement("button", {
      type: "button",
      onClick: () => openEdit(std),
      className: "text-xs text-slate-500 hover:text-slate-800"
    }, "Tahrir")));
  })), React.createElement(Modal, {
    isOpen: !!selectedStudent,
    onClose: () => setSelectedStudentId(null),
    title: selectedStudent ? `O‘quvchi Profili: ${selectedStudent.firstName} ${selectedStudent.lastName} (${selectedStudent.id})` : '',
    maxWidth: "max-w-4xl"
  }, selectedStudent && (() => {
    const crs = db.courses.find(c => c.id === selectedStudent.courseId);
    const grp = db.groups.find(g => g.id === selectedStudent.groupId);
    const fin = calculateStudentFinancials(selectedStudent.id, db.invoices, db.payments);
    const rt = ratings.find(r => r.student.id === selectedStudent.id);
    const stdEnrollments = db.enrollments.filter(e => e.studentId === selectedStudent.id);
    const stdAttendance = db.attendance.filter(a => a.studentId === selectedStudent.id);
    const stdPayments = db.payments.filter(p => p.studentId === selectedStudent.id);
    const stdHomeworks = db.homework.filter(h => h.groupId === selectedStudent.groupId);
    const stdExamResults = db.examResults.filter(er => er.studentId === selectedStudent.id);
    const stdCerts = db.certificates.filter(c => c.studentId === selectedStudent.id);
    return React.createElement("div", {
      className: "space-y-4 text-xs"
    }, React.createElement("div", {
      className: "flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
    }, React.createElement("div", {
      className: "flex items-center gap-3"
    }, React.createElement("div", {
      className: "w-12 h-12 rounded-2xl bg-indigo-600 text-white font-extrabold text-base flex items-center justify-center"
    }, selectedStudent.avatar), React.createElement("div", null, React.createElement("div", {
      className: "text-base font-bold text-slate-900 dark:text-white"
    }, selectedStudent.firstName, " ", selectedStudent.lastName), React.createElement("div", {
      className: "text-slate-500"
    }, selectedStudent.phone, " \u2022 ", selectedStudent.telegram, " \u2022 ", grp?.name))), React.createElement("div", {
      className: "flex flex-wrap items-center gap-2"
    }, React.createElement("button", {
      type: "button",
      onClick: () => {
        onOpenPdf({
          title: `O‘quvchi Ma’lumotnomasi — ${selectedStudent.firstName} ${selectedStudent.lastName}`,
          subtitle: `${db.settings.academyName} rasmiy o‘quvchi profili ko‘chirmasi`,
          type: 'profile',
          meta: [{
            label: 'O‘quvchi ID',
            value: selectedStudent.id
          }, {
            label: 'Telefon',
            value: selectedStudent.phone
          }, {
            label: 'Kurs',
            value: crs?.name || ''
          }, {
            label: 'Guruh',
            value: grp?.name || ''
          }, {
            label: 'Reyting bali',
            value: `${rt?.totalRating || 0} ball (#${rt?.rank || 1}-o‘rin)`
          }, {
            label: 'Joriy qarzdorlik',
            value: formatUZS(fin.totalDebt)
          }],
          qrValue: `STUDENT:${selectedStudent.id}`
        });
      },
      className: "px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1"
    }, React.createElement(Printer, {
      className: "w-3.5 h-3.5"
    }), " PDF Profil"), React.createElement("button", {
      type: "button",
      onClick: () => {
        setSelectedStudentId(null);
        onNavigate('finance');
      },
      className: "px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-semibold"
    }, "To\u2018lov qabul qilish"), React.createElement("button", {
      type: "button",
      onClick: () => {
        setSelectedStudentId(null);
        onNavigate('certificates');
      },
      className: "px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-semibold"
    }, "Sertifikat yaratish"))), React.createElement("div", {
      className: "flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-700 pb-2"
    }, [['info', '1. Umumiy ma’lumot'], ['groups', '2. Kurs va guruhlar'], ['attendance', '3. Davomat'], ['payments', '4. To‘lovlar'], ['homework', '5. Uyga vazifalar'], ['exams', '6. Imtihonlar'], ['rating', '7. Reyting'], ['certificates', '8. Sertifikatlar'], ['history', '9. Faoliyat tarixi']].map(([key, label]) => React.createElement("button", {
      key: key,
      type: "button",
      onClick: () => setProfileTab(key),
      className: `px-3 py-1.5 rounded-xl font-semibold transition-colors ${profileTab === key ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'}`
    }, label))), profileTab === 'info' && React.createElement("div", {
      className: "grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700"
    }, React.createElement("div", null, React.createElement("span", {
      className: "text-slate-400"
    }, "Tug\u2018ilgan sana:"), " ", React.createElement("strong", null, selectedStudent.birthDate)), React.createElement("div", null, React.createElement("span", {
      className: "text-slate-400"
    }, "Jinsi:"), " ", React.createElement("strong", null, selectedStudent.gender || 'Kiritilmagan')), React.createElement("div", null, React.createElement("span", {
      className: "text-slate-400"
    }, "Ota-ona telefoni:"), " ", React.createElement("strong", null, selectedStudent.parentPhone || '-')), React.createElement("div", null, React.createElement("span", {
      className: "text-slate-400"
    }, "Manzil:"), " ", React.createElement("strong", null, selectedStudent.address || '-')), React.createElement("div", null, React.createElement("span", {
      className: "text-slate-400"
    }, "Qabul qilingan sana:"), " ", React.createElement("strong", null, selectedStudent.enrolledDate)), React.createElement("div", null, React.createElement("span", {
      className: "text-slate-400"
    }, "Oylik to\u2018lov:"), " ", React.createElement("strong", null, formatUZS(selectedStudent.monthlyFee))), React.createElement("div", null, React.createElement("span", {
      className: "text-slate-400"
    }, "Chegirma:"), " ", React.createElement("strong", null, selectedStudent.discountType === 'percent' ? `${selectedStudent.discountValue}%` : formatUZS(selectedStudent.discountValue))), React.createElement("div", null, React.createElement("span", {
      className: "text-slate-400"
    }, "Holati:"), " ", React.createElement(Badge, {
      variant: getStatusVariant(selectedStudent.status)
    }, selectedStudent.status)), React.createElement("div", {
      className: "sm:col-span-2"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Izoh:"), " ", React.createElement("strong", null, selectedStudent.notes))), profileTab === 'groups' && React.createElement("div", {
      className: "space-y-2"
    }, React.createElement("div", {
      className: "font-bold text-slate-700 dark:text-slate-200"
    }, "Guruhga a\u2019zolik tarixi (Enrollments)"), stdEnrollments.map(en => {
      const g = db.groups.find(x => x.id === en.groupId);
      const c = db.courses.find(x => x.id === en.courseId);
      return React.createElement("div", {
        key: en.id,
        className: "p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between"
      }, React.createElement("div", null, React.createElement("div", {
        className: "font-bold"
      }, g?.name, " \u2014 ", c?.name), React.createElement("div", {
        className: "text-slate-500"
      }, "Qo\u2018shilgan: ", en.joinedDate, " ", en.leftDate ? `• Chiqqan: ${en.leftDate}` : '')), React.createElement(Badge, {
        variant: getStatusVariant(en.status)
      }, en.status));
    })), profileTab === 'attendance' && React.createElement("div", {
      className: "space-y-2"
    }, React.createElement("div", {
      className: "font-bold"
    }, "Davomat ko\u2018rsatkichi: ", rt?.attendancePercent || 0, "% (", stdAttendance.length, " ta dars yozuvi)"), React.createElement("div", {
      className: "max-h-56 overflow-y-auto space-y-1.5"
    }, stdAttendance.map(a => React.createElement("div", {
      key: a.id,
      className: "p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 flex items-center justify-between"
    }, React.createElement("span", null, a.date, " ", a.comment ? `(${a.comment})` : ''), React.createElement(Badge, {
      variant: getStatusVariant(a.status)
    }, a.status))))), profileTab === 'payments' && React.createElement("div", {
      className: "space-y-3"
    }, React.createElement("div", {
      className: "grid grid-cols-3 gap-3"
    }, React.createElement("div", {
      className: "p-3 rounded-xl bg-slate-50 dark:bg-slate-900"
    }, "Jami hisoblangan: ", React.createElement("strong", null, formatUZS(fin.totalBilled))), React.createElement("div", {
      className: "p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700"
    }, "To\u2018langan: ", React.createElement("strong", null, formatUZS(fin.totalPaid))), React.createElement("div", {
      className: "p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700"
    }, "Qarzdorlik: ", React.createElement("strong", null, formatUZS(fin.totalDebt)))), React.createElement("div", {
      className: "space-y-1.5"
    }, stdPayments.map(p => React.createElement("div", {
      key: p.id,
      className: "p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between"
    }, React.createElement("div", null, React.createElement("div", {
      className: "font-bold"
    }, p.receiptNumber, " \u2014 ", formatUZS(p.amount)), React.createElement("div", {
      className: "text-slate-500"
    }, p.date, " \u2022 ", p.method, " \u2022 Davr: ", p.period)), React.createElement(Badge, {
      variant: getStatusVariant(p.status)
    }, p.status))))), profileTab === 'homework' && React.createElement("div", {
      className: "space-y-2"
    }, stdHomeworks.map(hw => {
      const sub = db.submissions.find(s => s.homeworkId === hw.id && s.studentId === selectedStudent.id);
      return React.createElement("div", {
        key: hw.id,
        className: "p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between"
      }, React.createElement("div", null, React.createElement("div", {
        className: "font-bold"
      }, hw.title), React.createElement("div", {
        className: "text-slate-500"
      }, "Muddat: ", hw.dueDate, " \u2022 Ball: ", sub?.score ?? 'Baholanmagan', " / ", hw.maxScore)), React.createElement(Badge, {
        variant: getStatusVariant(sub?.status || 'Yangi')
      }, sub?.status || 'Topshirilmagan'));
    })), profileTab === 'exams' && React.createElement("div", {
      className: "space-y-2"
    }, stdExamResults.map(er => {
      const ex = db.exams.find(e => e.id === er.examId);
      return React.createElement("div", {
        key: er.id,
        className: "p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between"
      }, React.createElement("div", null, React.createElement("div", {
        className: "font-bold"
      }, ex?.name, " (", ex?.type, ")"), React.createElement("div", {
        className: "text-slate-500"
      }, er.comment)), React.createElement(Badge, {
        variant: er.passed ? 'success' : 'danger'
      }, er.score, " ball (", er.percentage, "%)"));
    })), profileTab === 'rating' && rt && React.createElement("div", {
      className: "p-4 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-2"
    }, React.createElement("div", {
      className: "text-base font-extrabold text-indigo-600"
    }, "Umumiy Reyting: ", rt.totalRating, " ball (#", rt.rank, "-o\u2018rin)"), React.createElement("div", null, "\u2022 Imtihon ko\u2018rsatkichi (", db.settings.ratingWeights.exam, "% og\u2018irlik): ", React.createElement("strong", null, rt.examPercent, "%")), React.createElement("div", null, "\u2022 Uyga vazifalar (", db.settings.ratingWeights.homework, "% og\u2018irlik): ", React.createElement("strong", null, rt.homeworkPercent, "%")), React.createElement("div", null, "\u2022 Davomat (", db.settings.ratingWeights.attendance, "% og\u2018irlik): ", React.createElement("strong", null, rt.attendancePercent, "%"))), profileTab === 'certificates' && React.createElement("div", {
      className: "space-y-2"
    }, stdCerts.length === 0 ? React.createElement("div", {
      className: "p-4 text-center text-slate-500"
    }, "Hozircha sertifikat berilmagan.") : stdCerts.map(c => React.createElement("div", {
      key: c.id,
      className: "p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between"
    }, React.createElement("div", null, React.createElement("div", {
      className: "font-bold"
    }, c.certificateNumber, " (", c.template, ")"), React.createElement("div", {
      className: "text-slate-500"
    }, "Berilgan: ", c.issueDate, " \u2022 Yakuniy ball: ", c.finalScore, "%")), React.createElement(Badge, {
      variant: getStatusVariant(c.status)
    }, c.status)))), profileTab === 'history' && React.createElement("div", {
      className: "space-y-1.5"
    }, React.createElement("div", {
      className: "p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900"
    }, "\u2022 Qabul qilindi: ", selectedStudent.enrolledDate, " (Yaratdi: ", selectedStudent.createdBy, ")"), React.createElement("div", {
      className: "p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900"
    }, "\u2022 Oxirgi yangilanish: ", selectedStudent.updatedAt)));
  })()), React.createElement(Modal, {
    isOpen: isModalOpen,
    onClose: () => setIsModalOpen(false),
    title: editingStudent ? 'O‘quvchini tahrirlash' : 'Yangi o‘quvchi qo‘shish'
  }, React.createElement("form", {
    onSubmit: handleSaveStudent,
    className: "space-y-4 text-xs"
  }, React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 gap-3.5"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Ism *"), React.createElement("input", {
    type: "text",
    required: true,
    value: form.firstName,
    onChange: e => setForm({
      ...form,
      firstName: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Familiya *"), React.createElement("input", {
    type: "text",
    required: true,
    value: form.lastName,
    onChange: e => setForm({
      ...form,
      lastName: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Telefon (+998 XX XXX XX XX) *"), React.createElement("input", {
    type: "text",
    required: true,
    value: form.phone,
    onChange: e => setForm({
      ...form,
      phone: formatPhoneInput(e.target.value)
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Ota-ona telefoni"), React.createElement("input", {
    type: "text",
    value: form.parentPhone,
    onChange: e => setForm({
      ...form,
      parentPhone: formatPhoneInput(e.target.value)
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Tug\u2018ilgan sana (DD.MM.YYYY)"), React.createElement("input", {
    type: "text",
    value: form.birthDate,
    onChange: e => setForm({
      ...form,
      birthDate: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Telegram username"), React.createElement("input", {
    type: "text",
    value: form.telegram,
    onChange: e => setForm({
      ...form,
      telegram: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Kurs *"), React.createElement("select", {
    value: form.courseId,
    onChange: e => {
      const crsId = e.target.value;
      const crs = db.courses.find(c => c.id === crsId);
      const firstGrp = db.groups.find(g => g.courseId === crsId) || db.groups[0];
      setForm({
        ...form,
        courseId: crsId,
        groupId: firstGrp.id,
        monthlyFee: crs?.monthlyPrice || 1200000
      });
    },
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.courses.map(c => React.createElement("option", {
    key: c.id,
    value: c.id
  }, c.name)))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Guruh *"), React.createElement("select", {
    value: form.groupId,
    onChange: e => setForm({
      ...form,
      groupId: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.groups.map(g => React.createElement("option", {
    key: g.id,
    value: g.id
  }, g.name, " (", g.studentIds.length, "/", g.maxCapacity, ")")))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Oylik to\u2018lov (so\u2018m)"), React.createElement("input", {
    type: "number",
    min: 0,
    value: form.monthlyFee,
    onChange: e => setForm({
      ...form,
      monthlyFee: Math.max(0, parseInt(e.target.value || '0', 10))
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", {
    className: "grid grid-cols-2 gap-2"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Chegirma turi"), React.createElement("select", {
    value: form.discountType,
    onChange: e => setForm({
      ...form,
      discountType: e.target.value
    }),
    className: "w-full px-2 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "percent"
  }, "Foizli (%)"), React.createElement("option", {
    value: "fixed"
  }, "Summa (UZS)"))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Qiymati"), React.createElement("input", {
    type: "number",
    min: 0,
    value: form.discountValue,
    onChange: e => setForm({
      ...form,
      discountValue: Math.max(0, parseInt(e.target.value || '0', 10))
    }),
    className: "w-full px-2 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Holati"), React.createElement("select", {
    value: form.status,
    onChange: e => setForm({
      ...form,
      status: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "Faol"
  }, "Faol"), React.createElement("option", {
    value: "Vaqtincha to\u2018xtatgan"
  }, "Vaqtincha to\u2018xtatgan"), React.createElement("option", {
    value: "Kursni tugatgan"
  }, "Kursni tugatgan"), React.createElement("option", {
    value: "Tark etgan"
  }, "Tark etgan"), React.createElement("option", {
    value: "Arxivlangan"
  }, "Arxivlangan"))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Manzil"), React.createElement("input", {
    type: "text",
    value: form.address,
    onChange: e => setForm({
      ...form,
      address: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }))), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsModalOpen(false),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "submit",
    className: "px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold"
  }, "Saqlash")))), React.createElement(ConfirmDialog, {
    isOpen: !!archiveConfirmStudent,
    onClose: () => setArchiveConfirmStudent(null),
    onConfirm: () => archiveConfirmStudent && handleArchiveStudent(archiveConfirmStudent),
    title: "O\u2018quvchini arxivlash",
    message: `${archiveConfirmStudent?.firstName} ${archiveConfirmStudent?.lastName} moliyaviy to‘lovlar va davomat tarixiga ega. Ma’lumotlar yaxlitligini buzmaslik uchun o‘quvchi butunlay o‘chirilmaydi, balki Arxivga o‘tkaziladi. Tasdiqlaysizmi?`,
    confirmLabel: "Arxivga o\u2018tkazish"
  }));
};
const CoursesView = ({
  db,
  currentUser,
  onUpdateDB,
  showToast
}) => {
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    category: 'Dasturlash',
    durationMonths: 6,
    totalLessons: 72,
    monthlyPrice: 1200000,
    fullPrice: 7200000,
    lessonDurationMin: 120,
    maxCapacity: 15,
    level: 'Boshlang‘ich',
    syllabusText: '',
    color: '#6366F1'
  });
  const canEdit = currentUser.role === 'director' || currentUser.role === 'admin';
  const openAdd = () => {
    setEditingCourse(null);
    setForm({
      name: '',
      description: '',
      category: 'Dasturlash',
      durationMonths: 6,
      totalLessons: 72,
      monthlyPrice: 1200000,
      fullPrice: 7200000,
      lessonDurationMin: 120,
      maxCapacity: 15,
      level: 'Boshlang‘ich',
      syllabusText: '1-modul: Kirish\n2-modul: Asosiy texnologiyalar\n3-modul: Amaliy portfolio loyiha',
      color: '#6366F1'
    });
    setIsModalOpen(true);
  };
  const openEdit = crs => {
    setEditingCourse(crs);
    setForm({
      name: crs.name,
      description: crs.description,
      category: crs.category,
      durationMonths: crs.durationMonths,
      totalLessons: crs.totalLessons,
      monthlyPrice: crs.monthlyPrice,
      fullPrice: crs.fullPrice,
      lessonDurationMin: crs.lessonDurationMin,
      maxCapacity: crs.maxCapacity,
      level: crs.level,
      syllabusText: crs.syllabus.join('\n'),
      color: crs.color
    });
    setIsModalOpen(true);
  };
  const handleSaveCourse = e => {
    e.preventDefault();
    if (!form.name.trim()) {
      showToast('Kurs nomini kiriting!', 'error');
      return;
    }
    const now = getNowTimestamp();
    const syllabus = form.syllabusText.split('\n').map(s => s.trim()).filter(Boolean);
    if (editingCourse) {
      onUpdateDB(prev => ({
        ...prev,
        courses: prev.courses.map(c => c.id === editingCourse.id ? {
          ...c,
          ...form,
          syllabus,
          updatedAt: now
        } : c)
      }), {
        action: 'UPDATE',
        module: 'Kurslar',
        objectId: editingCourse.id,
        fields: 'name, monthlyPrice',
        oldVal: editingCourse.name,
        newVal: form.name
      });
      showToast('Kurs ma’lumotlari yangilandi!');
    } else {
      const newCrs = {
        id: generateId('crs'),
        name: form.name,
        description: form.description,
        category: form.category,
        durationMonths: form.durationMonths,
        totalLessons: form.totalLessons,
        monthlyPrice: form.monthlyPrice,
        fullPrice: form.fullPrice,
        lessonDurationMin: form.lessonDurationMin,
        maxCapacity: form.maxCapacity,
        level: form.level,
        teacherIds: ['emp_t1'],
        syllabus,
        color: form.color,
        iconName: 'Code',
        status: 'Faol',
        createdAt: getTodayDDMMYYYY(),
        updatedAt: now,
        createdBy: currentUser.username
      };
      onUpdateDB(prev => ({
        ...prev,
        courses: [...prev.courses, newCrs]
      }), {
        action: 'CREATE',
        module: 'Kurslar',
        objectId: newCrs.id,
        fields: 'name',
        oldVal: '-',
        newVal: newCrs.name
      });
      showToast('Yangi o‘quv kursi yaratildi!');
    }
    setIsModalOpen(false);
  };
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", null, React.createElement("h2", {
    className: "text-base font-bold text-slate-900 dark:text-white"
  }, "O\u2018quv Kurslari Katalogi (", db.courses.length, " ta)"), React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "Har bir yo\u2018nalish bo\u2018yicha guruhlar, o\u2018quvchilar soni, o\u2018quv dasturi va tushum tahlili")), canEdit && React.createElement("button", {
    type: "button",
    onClick: openAdd,
    className: "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
  }, React.createElement(Plus, {
    className: "w-4 h-4"
  }), " Yangi kurs qo\u2018shish")), React.createElement("div", {
    className: "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4"
  }, db.courses.map(crs => {
    const crsGroups = db.groups.filter(g => g.courseId === crs.id);
    const crsStudents = db.students.filter(s => s.courseId === crs.id && s.status !== 'Arxivlangan');
    const crsTeachers = db.employees.filter(e => crs.teacherIds.includes(e.id));
    const crsRevenue = db.payments.filter(p => p.courseId === crs.id && p.status === 'Tasdiqlangan' && !p.isDemo).reduce((s, p) => s + p.amount, 0);
    return React.createElement("div", {
      key: crs.id,
      className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 flex flex-col justify-between hover:border-indigo-400 transition-all shadow-sm"
    }, React.createElement("div", null, React.createElement("div", {
      className: "flex items-start justify-between gap-2"
    }, React.createElement("div", {
      className: "w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold shadow-sm",
      style: {
        backgroundColor: crs.color
      }
    }, React.createElement(BookOpen, {
      className: "w-5 h-5"
    })), React.createElement(Badge, {
      variant: "info"
    }, crs.category, " \u2022 ", crs.level)), React.createElement("h3", {
      className: "text-base font-bold text-slate-900 dark:text-white mt-3"
    }, crs.name), React.createElement("p", {
      className: "text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2"
    }, crs.description), React.createElement("div", {
      className: "mt-4 pt-3 border-t border-slate-100 dark:border-slate-700 space-y-1.5 text-xs"
    }, React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Davomiyligi:"), " ", React.createElement("strong", null, crs.durationMonths, " oy (", crs.totalLessons, " dars \u2022 ", crs.lessonDurationMin, " daq)")), React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Oylik narxi:"), " ", React.createElement("strong", {
      className: "text-indigo-600 dark:text-indigo-400"
    }, formatUZS(crs.monthlyPrice))), React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Guruhlar / O\u2018quvchilar:"), " ", React.createElement("strong", null, crsGroups.length, " ta / ", crsStudents.length, " nafar")), React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "O\u2018qituvchilar:"), " ", React.createElement("strong", {
      className: "truncate max-w-[140px]"
    }, crsTeachers.map(t => t.fullName).join(', ') || 'Mentor')), (currentUser.role === 'director' || currentUser.role === 'admin') && React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Kurs tushumi:"), " ", React.createElement("strong", {
      className: "text-emerald-600"
    }, formatUZS(crsRevenue))))), React.createElement("div", {
      className: "mt-4 pt-3 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between"
    }, React.createElement("button", {
      type: "button",
      onClick: () => setSelectedCourse(crs),
      className: "text-xs font-semibold text-indigo-600 hover:underline"
    }, "O\u2018quv dasturi (", crs.syllabus.length, " modul) \u2192"), canEdit && React.createElement("button", {
      type: "button",
      onClick: () => openEdit(crs),
      className: "p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500"
    }, React.createElement(Edit, {
      className: "w-3.5 h-3.5"
    }))));
  })), React.createElement(Modal, {
    isOpen: !!selectedCourse,
    onClose: () => setSelectedCourse(null),
    title: `O‘quv dasturi: ${selectedCourse?.name}`
  }, selectedCourse && React.createElement("div", {
    className: "space-y-4 text-xs"
  }, React.createElement("p", {
    className: "text-slate-600 dark:text-slate-300"
  }, selectedCourse.description), React.createElement("div", {
    className: "grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", null, "Oylik narx: ", React.createElement("strong", null, formatUZS(selectedCourse.monthlyPrice))), React.createElement("div", null, "To\u2018liq kurs narxi: ", React.createElement("strong", null, formatUZS(selectedCourse.fullPrice))), React.createElement("div", null, "Maksimal guruh sig\u2018imi: ", React.createElement("strong", null, selectedCourse.maxCapacity, " o\u2018quvchi")), React.createElement("div", null, "Dars davomiyligi: ", React.createElement("strong", null, selectedCourse.lessonDurationMin, " daqiqa"))), React.createElement("div", null, React.createElement("h4", {
    className: "font-bold text-slate-900 dark:text-white mb-2"
  }, "O\u2018quv dasturi modullari:"), React.createElement("div", {
    className: "space-y-2"
  }, selectedCourse.syllabus.map((mod, i) => React.createElement("div", {
    key: i,
    className: "p-3 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-800 flex items-center gap-2.5"
  }, React.createElement("span", {
    className: "w-6 h-6 rounded-lg bg-indigo-600 text-white font-bold flex items-center justify-center"
  }, i + 1), React.createElement("span", {
    className: "font-semibold text-slate-800 dark:text-slate-200"
  }, mod))))))), React.createElement(Modal, {
    isOpen: isModalOpen,
    onClose: () => setIsModalOpen(false),
    title: editingCourse ? 'Kursni tahrirlash' : 'Yangi kurs yaratish'
  }, React.createElement("form", {
    onSubmit: handleSaveCourse,
    className: "space-y-4 text-xs"
  }, React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 gap-3.5"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Kurs nomi *"), React.createElement("input", {
    type: "text",
    required: true,
    value: form.name,
    onChange: e => setForm({
      ...form,
      name: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Kategoriya"), React.createElement("select", {
    value: form.category,
    onChange: e => setForm({
      ...form,
      category: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "Dasturlash"
  }, "Dasturlash"), React.createElement("option", {
    value: "Dizayn"
  }, "Dizayn"), React.createElement("option", {
    value: "Marketing"
  }, "Marketing"), React.createElement("option", {
    value: "Savodxonlik"
  }, "Savodxonlik"), React.createElement("option", {
    value: "Sun\u2019iy intellekt"
  }, "Sun\u2019iy intellekt"))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Davomiyligi (oy)"), React.createElement("input", {
    type: "number",
    min: 1,
    value: form.durationMonths,
    onChange: e => setForm({
      ...form,
      durationMonths: Math.max(1, parseInt(e.target.value || '1', 10))
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Darslar soni"), React.createElement("input", {
    type: "number",
    min: 1,
    value: form.totalLessons,
    onChange: e => setForm({
      ...form,
      totalLessons: Math.max(1, parseInt(e.target.value || '1', 10))
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Oylik narxi (so\u2018m)"), React.createElement("input", {
    type: "number",
    min: 0,
    value: form.monthlyPrice,
    onChange: e => {
      const mp = Math.max(0, parseInt(e.target.value || '0', 10));
      setForm({
        ...form,
        monthlyPrice: mp,
        fullPrice: mp * form.durationMonths
      });
    },
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Maksimal guruh sig\u2018imi"), React.createElement("input", {
    type: "number",
    min: 1,
    value: form.maxCapacity,
    onChange: e => setForm({
      ...form,
      maxCapacity: Math.max(1, parseInt(e.target.value || '10', 10))
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Tavsifi"), React.createElement("textarea", {
    rows: 2,
    value: form.description,
    onChange: e => setForm({
      ...form,
      description: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "O\u2018quv dasturi (har bir qatorda bitta modul)"), React.createElement("textarea", {
    rows: 4,
    value: form.syllabusText,
    onChange: e => setForm({
      ...form,
      syllabusText: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsModalOpen(false),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "submit",
    className: "px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold"
  }, "Saqlash")))));
};
const GroupsView = ({
  db,
  currentUser,
  onUpdateDB,
  showToast
}) => {
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [groupTab, setGroupTab] = useState('students');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState(null);
  const [form, setForm] = useState({
    name: '',
    courseId: db.courses[0]?.id || 'crs_1',
    teacherId: 'emp_t1',
    maxCapacity: 15,
    startDate: '01.12.2026',
    endDate: '01.06.2027',
    days: 'Du-Chor-Ju',
    startTime: '14:00',
    endTime: '16:00',
    roomId: 'room_1',
    status: 'Faol'
  });
  const visibleGroups = useMemo(() => {
    return db.groups.filter(g => {
      if (currentUser.role === 'teacher' && g.teacherId !== (currentUser.linkedEntityId || 'emp_t1')) return false;
      if (currentUser.role === 'student') {
        const std = db.students.find(s => s.id === (currentUser.linkedEntityId || 'std_1'));
        if (std && g.id !== std.groupId) return false;
      }
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      return true;
    });
  }, [db.groups, db.students, currentUser, statusFilter]);
  const openAdd = () => {
    setEditingGroup(null);
    setForm({
      name: 'FE-103 (Yangi guruh)',
      courseId: db.courses[0]?.id || 'crs_1',
      teacherId: 'emp_t1',
      maxCapacity: 15,
      startDate: '01.12.2026',
      endDate: '01.06.2027',
      days: 'Du-Chor-Ju',
      startTime: '14:00',
      endTime: '16:00',
      roomId: 'room_1',
      status: 'Shakllanmoqda'
    });
    setIsModalOpen(true);
  };
  const openEdit = grp => {
    setEditingGroup(grp);
    setForm({
      name: grp.name,
      courseId: grp.courseId,
      teacherId: grp.teacherId,
      maxCapacity: grp.maxCapacity,
      startDate: grp.startDate,
      endDate: grp.endDate,
      days: grp.days,
      startTime: grp.startTime,
      endTime: grp.endTime,
      roomId: grp.roomId,
      status: grp.status
    });
    setIsModalOpen(true);
  };
  const handleSaveGroup = e => {
    e.preventDefault();
    const room = db.rooms.find(r => r.id === form.roomId);
    if (room && form.maxCapacity > room.capacity) {
      showToast(`Ogohlantirish: Tanlangan "${room.name}" sig‘imi (${room.capacity} ta) guruh maksimal sig‘imidan (${form.maxCapacity} ta) kichik!`, 'info');
    }
    const now = getNowTimestamp();
    if (editingGroup) {
      onUpdateDB(prev => ({
        ...prev,
        groups: prev.groups.map(g => g.id === editingGroup.id ? {
          ...g,
          ...form,
          updatedAt: now
        } : g)
      }), {
        action: 'UPDATE',
        module: 'Guruhlar',
        objectId: editingGroup.id,
        fields: 'name, status, roomId',
        oldVal: editingGroup.status,
        newVal: form.status
      });
      showToast('Guruh ma’lumotlari yangilandi!');
    } else {
      const newGrp = {
        id: generateId('grp'),
        ...form,
        studentIds: [],
        createdAt: getTodayDDMMYYYY(),
        updatedAt: now,
        createdBy: currentUser.username
      };
      onUpdateDB(prev => ({
        ...prev,
        groups: [...prev.groups, newGrp]
      }), {
        action: 'CREATE',
        module: 'Guruhlar',
        objectId: newGrp.id,
        fields: 'name',
        oldVal: '-',
        newVal: newGrp.name
      });
      showToast('Yangi guruh yaratildi!');
    }
    setIsModalOpen(false);
  };
  const selectedGroup = db.groups.find(g => g.id === selectedGroupId) || null;
  const canSeeFinance = currentUser.role === 'director' || currentUser.role === 'admin';
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", {
    className: "flex items-center gap-2"
  }, React.createElement("h2", {
    className: "text-base font-bold text-slate-900 dark:text-white"
  }, "O\u2018quv Guruhlari (", visibleGroups.length, " ta)"), React.createElement("select", {
    value: statusFilter,
    onChange: e => setStatusFilter(e.target.value),
    className: "px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  }, React.createElement("option", {
    value: "all"
  }, "Barcha holatlar"), React.createElement("option", {
    value: "Shakllanmoqda"
  }, "Shakllanmoqda"), React.createElement("option", {
    value: "Faol"
  }, "Faol"), React.createElement("option", {
    value: "Yakunlangan"
  }, "Yakunlangan"), React.createElement("option", {
    value: "To\u2018xtatilgan"
  }, "To\u2018xtatilgan"))), (currentUser.role === 'director' || currentUser.role === 'admin') && React.createElement("button", {
    type: "button",
    onClick: openAdd,
    className: "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
  }, React.createElement(Plus, {
    className: "w-4 h-4"
  }), " Yangi guruh ochish")), React.createElement("div", {
    className: "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
  }, visibleGroups.map(grp => {
    const crs = db.courses.find(c => c.id === grp.courseId);
    const tch = db.employees.find(e => e.id === grp.teacherId);
    const rm = db.rooms.find(r => r.id === grp.roomId);
    const grpAtt = calculateAttendancePercentage(db.attendance.filter(a => a.groupId === grp.id));
    const isOverCapacity = grp.studentIds.length > grp.maxCapacity || rm && grp.studentIds.length > rm.capacity;
    return React.createElement("div", {
      key: grp.id,
      className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-3 hover:border-indigo-400 transition-all"
    }, React.createElement("div", {
      className: "flex items-start justify-between"
    }, React.createElement("div", null, React.createElement("h3", {
      className: "text-base font-bold text-slate-900 dark:text-white"
    }, grp.name), React.createElement("div", {
      className: "text-xs text-indigo-600 dark:text-indigo-400 font-medium"
    }, crs?.name)), React.createElement(Badge, {
      variant: getStatusVariant(grp.status)
    }, grp.status)), isOverCapacity && React.createElement("div", {
      className: "p-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 text-[11px] text-amber-700 flex items-center gap-1.5"
    }, React.createElement(AlertTriangle, {
      className: "w-3.5 h-3.5 shrink-0"
    }), React.createElement("span", null, "Xona yoki guruh maksimal sig\u2018imi chegarasidan oshgan!")), React.createElement("div", {
      className: "text-xs space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-700"
    }, React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "O\u2018qituvchi:"), " ", React.createElement("strong", null, tch?.fullName)), React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Dars vaqti:"), " ", React.createElement("strong", null, grp.days, " \u2022 ", grp.startTime, "\u2013", grp.endTime)), React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Xona:"), " ", React.createElement("strong", null, rm?.name, " (Sig\u2018im: ", rm?.capacity, ")")), React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "O\u2018quvchilar:"), " ", React.createElement("strong", null, grp.studentIds.length, " / ", grp.maxCapacity, " nafar")), React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "O\u2018rtacha davomat:"), " ", React.createElement("strong", {
      className: "text-emerald-600"
    }, grpAtt.percent, "%"))), React.createElement("div", {
      className: "pt-2 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between"
    }, React.createElement("button", {
      type: "button",
      onClick: () => {
        setSelectedGroupId(grp.id);
        setGroupTab('students');
      },
      className: "text-xs font-semibold text-indigo-600 hover:underline"
    }, "Guruh profili (7 tab) \u2192"), (currentUser.role === 'director' || currentUser.role === 'admin') && React.createElement("button", {
      type: "button",
      onClick: () => openEdit(grp),
      className: "text-xs text-slate-500 hover:text-slate-800"
    }, "Tahrir")));
  })), React.createElement(Modal, {
    isOpen: !!selectedGroup,
    onClose: () => setSelectedGroupId(null),
    title: selectedGroup ? `Guruh Profili: ${selectedGroup.name}` : '',
    maxWidth: "max-w-4xl"
  }, selectedGroup && (() => {
    const grpStudents = db.students.filter(s => selectedGroup.studentIds.includes(s.id));
    const grpAtt = db.attendance.filter(a => a.groupId === selectedGroup.id);
    const grpSch = db.schedules.filter(s => s.groupId === selectedGroup.id);
    const grpHw = db.homework.filter(h => h.groupId === selectedGroup.id);
    const grpExams = db.exams.filter(e => e.groupId === selectedGroup.id);
    const grpPayments = db.payments.filter(p => p.groupId === selectedGroup.id && p.status === 'Tasdiqlangan');
    return React.createElement("div", {
      className: "space-y-4 text-xs"
    }, React.createElement("div", {
      className: "flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-700 pb-2"
    }, React.createElement("button", {
      type: "button",
      onClick: () => setGroupTab('students'),
      className: `px-3 py-1.5 rounded-xl font-semibold ${groupTab === 'students' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-700'}`
    }, "1. O\u2018quvchilar (", grpStudents.length, ")"), React.createElement("button", {
      type: "button",
      onClick: () => setGroupTab('attendance'),
      className: `px-3 py-1.5 rounded-xl font-semibold ${groupTab === 'attendance' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-700'}`
    }, "2. Davomat"), React.createElement("button", {
      type: "button",
      onClick: () => setGroupTab('schedule'),
      className: `px-3 py-1.5 rounded-xl font-semibold ${groupTab === 'schedule' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-700'}`
    }, "3. Dars jadvali"), React.createElement("button", {
      type: "button",
      onClick: () => setGroupTab('homework'),
      className: `px-3 py-1.5 rounded-xl font-semibold ${groupTab === 'homework' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-700'}`
    }, "4. Uyga vazifalar"), React.createElement("button", {
      type: "button",
      onClick: () => setGroupTab('exams'),
      className: `px-3 py-1.5 rounded-xl font-semibold ${groupTab === 'exams' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-700'}`
    }, "5. Imtihonlar"), React.createElement("button", {
      type: "button",
      onClick: () => setGroupTab('stats'),
      className: `px-3 py-1.5 rounded-xl font-semibold ${groupTab === 'stats' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-700'}`
    }, "6. Guruh statistikasi"), canSeeFinance && React.createElement("button", {
      type: "button",
      onClick: () => setGroupTab('finance'),
      className: `px-3 py-1.5 rounded-xl font-semibold ${groupTab === 'finance' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-700'}`
    }, "7. Moliyaviy ko\u2018rsatkichlar")), groupTab === 'students' && React.createElement("div", {
      className: "space-y-2"
    }, grpStudents.map(s => React.createElement("div", {
      key: s.id,
      className: "p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between"
    }, React.createElement("div", null, React.createElement("div", {
      className: "font-bold"
    }, s.firstName, " ", s.lastName), React.createElement("div", {
      className: "text-slate-500"
    }, s.phone, " \u2022 Qabul: ", s.enrolledDate)), React.createElement(Badge, {
      variant: getStatusVariant(s.status)
    }, s.status)))), groupTab === 'attendance' && React.createElement("div", {
      className: "space-y-2"
    }, React.createElement("div", {
      className: "font-bold"
    }, "Guruh o\u2018rtacha davomati: ", calculateAttendancePercentage(grpAtt).percent, "%"), grpAtt.slice(0, 10).map(a => {
      const st = db.students.find(s => s.id === a.studentId);
      return React.createElement("div", {
        key: a.id,
        className: "p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 flex justify-between"
      }, React.createElement("span", null, st?.firstName, " ", st?.lastName, " \u2014 ", a.date), React.createElement(Badge, {
        variant: getStatusVariant(a.status)
      }, a.status));
    })), groupTab === 'schedule' && React.createElement("div", {
      className: "space-y-2"
    }, grpSch.map(sch => React.createElement("div", {
      key: sch.id,
      className: "p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex justify-between"
    }, React.createElement("span", null, sch.date, " (", sch.startTime, "\u2013", sch.endTime, ") \u2014 ", sch.topic), React.createElement(Badge, {
      variant: getStatusVariant(sch.status)
    }, sch.status)))), groupTab === 'homework' && React.createElement("div", {
      className: "space-y-2"
    }, grpHw.map(h => React.createElement("div", {
      key: h.id,
      className: "p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex justify-between"
    }, React.createElement("div", null, React.createElement("div", {
      className: "font-bold"
    }, h.title), React.createElement("div", {
      className: "text-slate-500"
    }, "Topshirish muddati: ", h.dueDate)), React.createElement(Badge, {
      variant: "info"
    }, "Maks: ", h.maxScore, " ball")))), groupTab === 'exams' && React.createElement("div", {
      className: "space-y-2"
    }, grpExams.map(ex => React.createElement("div", {
      key: ex.id,
      className: "p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex justify-between"
    }, React.createElement("div", null, React.createElement("div", {
      className: "font-bold"
    }, ex.name, " (", ex.type, ")"), React.createElement("div", {
      className: "text-slate-500"
    }, "Sana: ", ex.date, " \u2022 O\u2018tish bali: ", ex.passingScore)), React.createElement(Badge, {
      variant: "success"
    }, ex.status)))), groupTab === 'stats' && React.createElement("div", {
      className: "grid grid-cols-2 sm:grid-cols-3 gap-3"
    }, React.createElement("div", {
      className: "p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900"
    }, "Sig\u2018im bandligi: ", React.createElement("strong", null, selectedGroup.studentIds.length, " / ", selectedGroup.maxCapacity)), React.createElement("div", {
      className: "p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900"
    }, "Davomat: ", React.createElement("strong", null, calculateAttendancePercentage(grpAtt).percent, "%")), React.createElement("div", {
      className: "p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900"
    }, "Darslar soni: ", React.createElement("strong", null, grpSch.length, " ta"))), groupTab === 'finance' && canSeeFinance && React.createElement("div", {
      className: "space-y-2"
    }, React.createElement("div", {
      className: "p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 font-bold"
    }, "Guruh bo\u2018yicha jami yig\u2018ilgan to\u2018lovlar: ", formatUZS(grpPayments.reduce((s, p) => s + p.amount, 0)))));
  })()), React.createElement(Modal, {
    isOpen: isModalOpen,
    onClose: () => setIsModalOpen(false),
    title: editingGroup ? 'Guruhni tahrirlash' : 'Yangi guruh yaratish'
  }, React.createElement("form", {
    onSubmit: handleSaveGroup,
    className: "space-y-4 text-xs"
  }, React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 gap-3.5"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Guruh nomi *"), React.createElement("input", {
    type: "text",
    required: true,
    value: form.name,
    onChange: e => setForm({
      ...form,
      name: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Kurs *"), React.createElement("select", {
    value: form.courseId,
    onChange: e => setForm({
      ...form,
      courseId: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.courses.map(c => React.createElement("option", {
    key: c.id,
    value: c.id
  }, c.name)))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "O\u2018qituvchi *"), React.createElement("select", {
    value: form.teacherId,
    onChange: e => setForm({
      ...form,
      teacherId: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.employees.filter(e => e.role === 'teacher').map(t => React.createElement("option", {
    key: t.id,
    value: t.id
  }, t.fullName)))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Xona *"), React.createElement("select", {
    value: form.roomId,
    onChange: e => setForm({
      ...form,
      roomId: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.rooms.map(r => React.createElement("option", {
    key: r.id,
    value: r.id
  }, r.name, " (Sig\u2018imi: ", r.capacity, ")")))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Dars kunlari"), React.createElement("select", {
    value: form.days,
    onChange: e => setForm({
      ...form,
      days: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "Du-Chor-Ju"
  }, "Du-Chor-Ju"), React.createElement("option", {
    value: "Se-Pay-Shan"
  }, "Se-Pay-Shan"), React.createElement("option", {
    value: "Har kuni"
  }, "Har kuni"))), React.createElement("div", {
    className: "grid grid-cols-2 gap-2"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Boshlanish vaqti"), React.createElement("input", {
    type: "time",
    value: form.startTime,
    onChange: e => setForm({
      ...form,
      startTime: e.target.value
    }),
    className: "w-full px-2 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Tugash vaqti"), React.createElement("input", {
    type: "time",
    value: form.endTime,
    onChange: e => setForm({
      ...form,
      endTime: e.target.value
    }),
    className: "w-full px-2 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Maksimal sig\u2018im"), React.createElement("input", {
    type: "number",
    min: 1,
    value: form.maxCapacity,
    onChange: e => setForm({
      ...form,
      maxCapacity: Math.max(1, parseInt(e.target.value || '12', 10))
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Holati"), React.createElement("select", {
    value: form.status,
    onChange: e => setForm({
      ...form,
      status: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "Shakllanmoqda"
  }, "Shakllanmoqda"), React.createElement("option", {
    value: "Faol"
  }, "Faol"), React.createElement("option", {
    value: "Yakunlangan"
  }, "Yakunlangan"), React.createElement("option", {
    value: "To\u2018xtatilgan"
  }, "To\u2018xtatilgan")))), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsModalOpen(false),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "submit",
    className: "px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold"
  }, "Saqlash")))));
};
const ScheduleAndRoomsView = ({
  db,
  currentUser,
  onUpdateDB,
  showToast
}) => {
  const [calendarMode, setCalendarMode] = useState('weekly');
  const [selectedRoomFilter, setSelectedRoomFilter] = useState('all');
  const [isLessonModalOpen, setIsLessonModalOpen] = useState(false);
  const [isRoomModalOpen, setIsRoomModalOpen] = useState(false);
  const [conflictAlert, setConflictAlert] = useState('');
  const [lessonForm, setLessonForm] = useState({
    groupId: db.groups[0]?.id || 'grp_1',
    roomId: db.rooms[0]?.id || 'room_1',
    date: '30.11.2026',
    startTime: '14:00',
    endTime: '16:00',
    topic: 'Yangi amaliy dars mashg‘uloti',
    repeatWeeklyCount: 1
  });
  const [roomForm, setRoomForm] = useState({
    name: '',
    capacity: 16,
    computersCount: 16,
    status: 'Bo‘sh'
  });
  const timeToMinutes = t => {
    const [h, m] = t.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const hasOverlap = (s1, e1, s2, e2) => {
    return Math.max(timeToMinutes(s1), timeToMinutes(s2)) < Math.min(timeToMinutes(e1), timeToMinutes(e2));
  };
  const handleAddLesson = e => {
    e.preventDefault();
    setConflictAlert('');
    const grp = db.groups.find(g => g.id === lessonForm.groupId);
    if (!grp) return;
    if (timeToMinutes(lessonForm.endTime) <= timeToMinutes(lessonForm.startTime)) {
      setConflictAlert('Tugash vaqti boshlanish vaqtidan keyin bo‘lishi shart!');
      return;
    }
    const roomConflict = db.schedules.find(s => s.status !== 'Bekor qilindi' && s.date === lessonForm.date && s.roomId === lessonForm.roomId && hasOverlap(lessonForm.startTime, lessonForm.endTime, s.startTime, s.endTime));
    if (roomConflict) {
      const cGrp = db.groups.find(g => g.id === roomConflict.groupId);
      const rm = db.rooms.find(r => r.id === lessonForm.roomId);
      const msg = `Vaqt to‘qnashuvi (Xona band)! "${rm?.name}" xonasida ${lessonForm.date} soat ${roomConflict.startTime}–${roomConflict.endTime} da "${cGrp?.name}" guruhining darsi mavjud.`;
      setConflictAlert(msg);
      showToast(msg, 'error');
      return;
    }
    const teacherConflict = db.schedules.find(s => s.status !== 'Bekor qilindi' && s.date === lessonForm.date && s.teacherId === grp.teacherId && hasOverlap(lessonForm.startTime, lessonForm.endTime, s.startTime, s.endTime));
    if (teacherConflict) {
      const cGrp = db.groups.find(g => g.id === teacherConflict.groupId);
      const tch = db.employees.find(emp => emp.id === grp.teacherId);
      const msg = `Vaqt to‘qnashuvi (O‘qituvchi band)! O‘qituvchi ${tch?.fullName} ${lessonForm.date} soat ${teacherConflict.startTime}–${teacherConflict.endTime} da "${cGrp?.name}" guruhida darsda.`;
      setConflictAlert(msg);
      showToast(msg, 'error');
      return;
    }
    const now = getNowTimestamp();
    const newLessons = [];
    const baseTs = parseDDMMYYYY(lessonForm.date) || Date.now();
    for (let w = 0; w < lessonForm.repeatWeeklyCount; w++) {
      const dObj = new Date(baseTs + w * 7 * 24 * 3600 * 1000);
      const dd = String(dObj.getDate()).padStart(2, '0');
      const mm = String(dObj.getMonth() + 1).padStart(2, '0');
      const yyyy = dObj.getFullYear();
      const dtStr = w === 0 ? lessonForm.date : `${dd}.${mm}.${yyyy}`;
      newLessons.push({
        id: generateId('sch'),
        courseId: grp.courseId,
        groupId: grp.id,
        teacherId: grp.teacherId,
        roomId: lessonForm.roomId,
        date: dtStr,
        dayOfWeek: grp.days,
        startTime: lessonForm.startTime,
        endTime: lessonForm.endTime,
        topic: w === 0 ? lessonForm.topic : `${lessonForm.topic} (${w + 1}-hafta)`,
        status: 'Rejalashtirilgan',
        createdAt: getTodayDDMMYYYY(),
        updatedAt: now,
        createdBy: currentUser.username
      });
    }
    onUpdateDB(prev => ({
      ...prev,
      schedules: [...newLessons, ...prev.schedules]
    }), {
      action: 'CREATE',
      module: 'Dars jadvali',
      objectId: newLessons[0].id,
      fields: 'date, roomId, groupId',
      oldVal: '-',
      newVal: `${grp.name} (${lessonForm.date})`
    });
    showToast(`${newLessons.length} ta dars jadvalga muvaffaqiyatli qo‘shildi!`);
    setIsLessonModalOpen(false);
  };
  const handleUpdateLessonStatus = (schId, status) => {
    onUpdateDB(prev => ({
      ...prev,
      schedules: prev.schedules.map(s => s.id === schId ? {
        ...s,
        status,
        updatedAt: getNowTimestamp()
      } : s)
    }));
    showToast(`Dars holati "${status}" deb belgilandi.`);
  };
  const handleAddRoom = e => {
    e.preventDefault();
    if (!roomForm.name.trim()) return;
    const newRoom = {
      id: generateId('room'),
      ...roomForm,
      createdAt: getTodayDDMMYYYY(),
      updatedAt: getNowTimestamp(),
      createdBy: currentUser.username
    };
    onUpdateDB(prev => ({
      ...prev,
      rooms: [...prev.rooms, newRoom]
    }));
    showToast('Yangi o‘quv xonasi qo‘shildi!');
    setIsRoomModalOpen(false);
  };
  const visibleSchedules = useMemo(() => {
    return db.schedules.filter(s => {
      if (currentUser.role === 'teacher' && s.teacherId !== (currentUser.linkedEntityId || 'emp_t1')) return false;
      if (currentUser.role === 'student') {
        const std = db.students.find(st => st.id === (currentUser.linkedEntityId || 'std_1'));
        if (std && s.groupId !== std.groupId) return false;
      }
      if (selectedRoomFilter !== 'all' && s.roomId !== selectedRoomFilter) return false;
      if (calendarMode === 'daily') return s.date === '29.11.2026' || s.date === '30.11.2026';
      return true;
    });
  }, [db.schedules, db.students, currentUser, selectedRoomFilter, calendarMode]);
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", {
    className: "flex flex-wrap items-center gap-1.5"
  }, [['daily', 'Kunlik'], ['weekly', 'Haftalik'], ['monthly', 'Oylik'], ['table', 'Jadval ko‘rinishi'], ['rooms', 'Xonalar (' + db.rooms.length + ')']].map(([key, label]) => React.createElement("button", {
    key: key,
    type: "button",
    onClick: () => setCalendarMode(key),
    className: `px-3 py-1.5 rounded-xl text-xs font-semibold ${calendarMode === key ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`
  }, label)), React.createElement("select", {
    value: selectedRoomFilter,
    onChange: e => setSelectedRoomFilter(e.target.value),
    className: "ml-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  }, React.createElement("option", {
    value: "all"
  }, "Barcha xonalar"), db.rooms.map(r => React.createElement("option", {
    key: r.id,
    value: r.id
  }, r.name)))), (currentUser.role === 'director' || currentUser.role === 'admin') && React.createElement("div", {
    className: "flex items-center gap-2"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsRoomModalOpen(true),
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
  }, "+ Xona qo\u2018shish"), React.createElement("button", {
    type: "button",
    onClick: () => {
      setConflictAlert('');
      setIsLessonModalOpen(true);
    },
    className: "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
  }, React.createElement(Plus, {
    className: "w-4 h-4"
  }), " Dars qo\u2018shish"))), calendarMode === 'rooms' ? React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
  }, db.rooms.map(rm => {
    const rmLessons = db.schedules.filter(s => s.roomId === rm.id && s.status !== 'Bekor qilindi');
    return React.createElement("div", {
      key: rm.id,
      className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3"
    }, React.createElement("div", {
      className: "flex items-center justify-between"
    }, React.createElement("h3", {
      className: "font-bold text-sm text-slate-900 dark:text-white"
    }, rm.name), React.createElement(Badge, {
      variant: rm.status === 'Bo‘sh' ? 'success' : rm.status === 'Band' ? 'warning' : 'danger'
    }, rm.status)), React.createElement("div", {
      className: "text-xs space-y-1 text-slate-600 dark:text-slate-300"
    }, React.createElement("div", null, "Maksimal sig\u2018imi: ", React.createElement("strong", null, rm.capacity, " o\u2018rin")), React.createElement("div", null, "Kompyuterlar soni: ", React.createElement("strong", null, rm.computersCount, " dona")), React.createElement("div", null, "Biriktirilgan darslar: ", React.createElement("strong", null, rmLessons.length, " ta"))));
  })) : calendarMode === 'table' ? React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
  }, React.createElement("div", {
    className: "overflow-x-auto"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
  }, React.createElement("tr", null, React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Sana va Vaqt"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Guruh va Kurs"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "O\u2018qituvchi"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Xona"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Mavzu"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Holati"), React.createElement("th", {
    className: "px-4 py-3 font-semibold text-right"
  }, "Boshqarish"))), React.createElement("tbody", {
    className: "divide-y divide-slate-200 dark:divide-slate-700"
  }, visibleSchedules.map(sch => {
    const grp = db.groups.find(g => g.id === sch.groupId);
    const crs = db.courses.find(c => c.id === sch.courseId);
    const tch = db.employees.find(e => e.id === sch.teacherId);
    const rm = db.rooms.find(r => r.id === sch.roomId);
    return React.createElement("tr", {
      key: sch.id,
      className: "hover:bg-slate-50/80 dark:hover:bg-slate-700/40"
    }, React.createElement("td", {
      className: "px-4 py-3 font-bold"
    }, sch.date, " \u2022 ", sch.startTime, "\u2013", sch.endTime), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("div", {
      className: "font-bold text-indigo-600"
    }, grp?.name), React.createElement("div", {
      className: "text-slate-400"
    }, crs?.name)), React.createElement("td", {
      className: "px-4 py-3"
    }, tch?.fullName), React.createElement("td", {
      className: "px-4 py-3"
    }, rm?.name), React.createElement("td", {
      className: "px-4 py-3"
    }, sch.topic), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement(Badge, {
      variant: getStatusVariant(sch.status)
    }, sch.status)), React.createElement("td", {
      className: "px-4 py-3 text-right space-x-1"
    }, currentUser.role !== 'student' && React.createElement(React.Fragment, null, React.createElement("button", {
      type: "button",
      onClick: () => handleUpdateLessonStatus(sch.id, 'O‘tildi'),
      className: "px-2 py-1 rounded-lg bg-emerald-50 text-emerald-600 font-semibold"
    }, "O\u2018tildi"), React.createElement("button", {
      type: "button",
      onClick: () => handleUpdateLessonStatus(sch.id, 'Ko‘chirildi'),
      className: "px-2 py-1 rounded-lg bg-amber-50 text-amber-600 font-semibold"
    }, "Ko\u2018chirish"), React.createElement("button", {
      type: "button",
      onClick: () => handleUpdateLessonStatus(sch.id, 'Bekor qilindi'),
      className: "px-2 py-1 rounded-lg bg-rose-50 text-rose-600 font-semibold"
    }, "Bekor"))));
  }))))) : React.createElement("div", {
    className: "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
  }, visibleSchedules.map(sch => {
    const grp = db.groups.find(g => g.id === sch.groupId);
    const crs = db.courses.find(c => c.id === sch.courseId);
    const tch = db.employees.find(e => e.id === sch.teacherId);
    const rm = db.rooms.find(r => r.id === sch.roomId);
    return React.createElement("div", {
      key: sch.id,
      className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2.5 shadow-sm"
    }, React.createElement("div", {
      className: "flex items-center justify-between"
    }, React.createElement("span", {
      className: "text-xs font-extrabold text-indigo-600 dark:text-indigo-400"
    }, sch.date, " \u2022 ", sch.startTime, "\u2013", sch.endTime), React.createElement(Badge, {
      variant: getStatusVariant(sch.status)
    }, sch.status)), React.createElement("div", {
      className: "font-bold text-sm text-slate-900 dark:text-white"
    }, grp?.name, " \u2014 ", crs?.name), React.createElement("p", {
      className: "text-xs text-slate-500"
    }, sch.topic), React.createElement("div", {
      className: "text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-700 flex justify-between"
    }, React.createElement("span", null, "Mentor: ", React.createElement("strong", null, tch?.fullName)), React.createElement("span", null, "Xona: ", React.createElement("strong", null, rm?.name))), currentUser.role !== 'student' && React.createElement("div", {
      className: "flex items-center gap-1.5 pt-2"
    }, React.createElement("button", {
      type: "button",
      onClick: () => handleUpdateLessonStatus(sch.id, 'O‘tildi'),
      className: "px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-semibold"
    }, "O\u2018tildi"), React.createElement("button", {
      type: "button",
      onClick: () => handleUpdateLessonStatus(sch.id, 'Ko‘chirildi'),
      className: "px-2 py-1 rounded-lg bg-amber-50 text-amber-700 text-[11px] font-semibold"
    }, "Ko\u2018chirish"), React.createElement("button", {
      type: "button",
      onClick: () => handleUpdateLessonStatus(sch.id, 'Bekor qilindi'),
      className: "px-2 py-1 rounded-lg bg-rose-50 text-rose-700 text-[11px] font-semibold"
    }, "Bekor qilish")));
  })), React.createElement(Modal, {
    isOpen: isLessonModalOpen,
    onClose: () => setIsLessonModalOpen(false),
    title: "Dars jadvaliga mashg\u2018ulot qo\u2018shish"
  }, React.createElement("form", {
    onSubmit: handleAddLesson,
    className: "space-y-4 text-xs"
  }, conflictAlert && React.createElement("div", {
    className: "p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 text-rose-700 dark:text-rose-200 font-medium"
  }, conflictAlert), React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 gap-3.5"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Guruh *"), React.createElement("select", {
    value: lessonForm.groupId,
    onChange: e => setLessonForm({
      ...lessonForm,
      groupId: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.groups.map(g => React.createElement("option", {
    key: g.id,
    value: g.id
  }, g.name)))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Xona *"), React.createElement("select", {
    value: lessonForm.roomId,
    onChange: e => setLessonForm({
      ...lessonForm,
      roomId: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.rooms.map(r => React.createElement("option", {
    key: r.id,
    value: r.id
  }, r.name)))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Sana (DD.MM.YYYY) *"), React.createElement("input", {
    type: "text",
    required: true,
    value: lessonForm.date,
    onChange: e => setLessonForm({
      ...lessonForm,
      date: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Haftalik takrorlash (necha hafta?)"), React.createElement("select", {
    value: lessonForm.repeatWeeklyCount,
    onChange: e => setLessonForm({
      ...lessonForm,
      repeatWeeklyCount: parseInt(e.target.value, 10)
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: 1
  }, "Faqat 1 marta"), React.createElement("option", {
    value: 2
  }, "2 hafta takrorlansin"), React.createElement("option", {
    value: 4
  }, "4 hafta (1 oy) takrorlansin"))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Boshlanish vaqti *"), React.createElement("input", {
    type: "time",
    required: true,
    value: lessonForm.startTime,
    onChange: e => setLessonForm({
      ...lessonForm,
      startTime: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Tugash vaqti *"), React.createElement("input", {
    type: "time",
    required: true,
    value: lessonForm.endTime,
    onChange: e => setLessonForm({
      ...lessonForm,
      endTime: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Dars mavzusi *"), React.createElement("input", {
    type: "text",
    required: true,
    value: lessonForm.topic,
    onChange: e => setLessonForm({
      ...lessonForm,
      topic: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsLessonModalOpen(false),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "submit",
    className: "px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold"
  }, "Tekshirish va Saqlash")))), React.createElement(Modal, {
    isOpen: isRoomModalOpen,
    onClose: () => setIsRoomModalOpen(false),
    title: "Yangi o\u2018quv xonasi qo\u2018shish",
    maxWidth: "max-w-md"
  }, React.createElement("form", {
    onSubmit: handleAddRoom,
    className: "space-y-4 text-xs"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Xona nomi *"), React.createElement("input", {
    type: "text",
    required: true,
    value: roomForm.name,
    onChange: e => setRoomForm({
      ...roomForm,
      name: e.target.value
    }),
    placeholder: "Masalan: 301 \u2014 Cyber Security Lab",
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", {
    className: "grid grid-cols-2 gap-3"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Sig\u2018imi (o\u2018rin)"), React.createElement("input", {
    type: "number",
    min: 1,
    value: roomForm.capacity,
    onChange: e => setRoomForm({
      ...roomForm,
      capacity: parseInt(e.target.value || '15', 10)
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Kompyuterlar soni"), React.createElement("input", {
    type: "number",
    min: 0,
    value: roomForm.computersCount,
    onChange: e => setRoomForm({
      ...roomForm,
      computersCount: parseInt(e.target.value || '15', 10)
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }))), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsRoomModalOpen(false),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "submit",
    className: "px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold"
  }, "Qo\u2018shish")))));
};
const AttendanceAndQRView = ({
  db,
  currentUser,
  onUpdateDB,
  showToast
}) => {
  const [subTab, setSubTab] = useState('journal');
  const availableGroups = useMemo(() => {
    if (currentUser.role === 'teacher') {
      return db.groups.filter(g => g.teacherId === (currentUser.linkedEntityId || 'emp_t1'));
    }
    return db.groups;
  }, [db.groups, currentUser]);
  const [selectedGroupId, setSelectedGroupId] = useState(availableGroups[0]?.id || 'grp_1');
  const groupSchedules = useMemo(() => db.schedules.filter(s => s.groupId === selectedGroupId), [db.schedules, selectedGroupId]);
  const [selectedScheduleId, setSelectedScheduleId] = useState(groupSchedules[0]?.id || 'sch_1');
  useEffect(() => {
    const firstSch = db.schedules.find(s => s.groupId === selectedGroupId);
    if (firstSch) setSelectedScheduleId(firstSch.id);
  }, [selectedGroupId, db.schedules]);
  const [qrDurationMin, setQrDurationMin] = useState(10);
  const [manualSessionInput, setManualSessionInput] = useState('');
  const [scannerStudentId, setScannerStudentId] = useState(currentUser.role === 'student' ? currentUser.linkedEntityId || 'std_1' : 'std_1');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef(null);
  const selectedGroup = db.groups.find(g => g.id === selectedGroupId) || db.groups[0];
  const selectedLesson = db.schedules.find(s => s.id === selectedScheduleId) || db.schedules[0];
  const groupStudents = useMemo(() => db.students.filter(s => selectedGroup?.studentIds.includes(s.id)), [db.students, selectedGroup]);
  const getStudentAttendanceForLesson = studentId => {
    return db.attendance.find(a => a.scheduleId === selectedScheduleId && a.studentId === studentId);
  };
  const handleMarkStatus = (studentId, status, comment = '', markedVia = 'manual') => {
    if (!selectedLesson || !selectedGroup) return;
    const existing = getStudentAttendanceForLesson(studentId);
    const now = getNowTimestamp();
    onUpdateDB(prev => {
      if (existing) {
        return {
          ...prev,
          attendance: prev.attendance.map(a => a.id === existing.id ? {
            ...a,
            status,
            comment: comment || a.comment,
            markedVia,
            updatedAt: now
          } : a)
        };
      } else {
        const newRec = {
          id: generateId('att'),
          scheduleId: selectedLesson.id,
          groupId: selectedGroup.id,
          studentId,
          date: selectedLesson.date,
          status,
          comment,
          markedVia,
          createdAt: selectedLesson.date,
          updatedAt: now,
          createdBy: currentUser.username
        };
        return {
          ...prev,
          attendance: [...prev.attendance, newRec]
        };
      }
    }, {
      action: 'ATTENDANCE',
      module: 'Davomat',
      objectId: selectedGroup.id,
      fields: `${studentId} -> ${status}`,
      oldVal: existing?.status || 'Belgilanmagan',
      newVal: status
    });
  };
  const handleMarkAllPresent = () => {
    if (!selectedLesson || !selectedGroup) return;
    const now = getNowTimestamp();
    onUpdateDB(prev => {
      const updated = [...prev.attendance];
      groupStudents.forEach(std => {
        const idx = updated.findIndex(a => a.scheduleId === selectedLesson.id && a.studentId === std.id);
        if (idx >= 0) {
          updated[idx] = {
            ...updated[idx],
            status: 'Keldi',
            updatedAt: now
          };
        } else {
          updated.push({
            id: generateId('att'),
            scheduleId: selectedLesson.id,
            groupId: selectedGroup.id,
            studentId: std.id,
            date: selectedLesson.date,
            status: 'Keldi',
            comment: '',
            markedVia: 'manual',
            createdAt: selectedLesson.date,
            updatedAt: now,
            createdBy: currentUser.username
          });
        }
      });
      return {
        ...prev,
        attendance: updated
      };
    }, {
      action: 'ATTENDANCE',
      module: 'Davomat',
      objectId: selectedGroup.id,
      fields: 'Barchasi -> Keldi',
      oldVal: '-',
      newVal: `${groupStudents.length} nafar o‘quvchi Keldi`
    });
    showToast(`${selectedGroup.name} guruhidagi barcha ${groupStudents.length} nafar o‘quvchi "Keldi" deb belgilandi!`);
  };
  const handleExportAttendanceExcel = () => {
    const headers = ['O‘quvchi ID', 'Ism va Familiya', 'Guruh', 'Dars sanasi', 'Holati', 'Usul', 'Izoh'];
    const rows = groupStudents.map(s => {
      const rec = getStudentAttendanceForLesson(s.id);
      return [s.id, `${s.firstName} ${s.lastName}`, selectedGroup?.name || '', selectedLesson?.date || '', rec?.status || 'Belgilanmagan', rec?.markedVia === 'qr' ? 'QR kod' : 'Qo‘lda', rec?.comment || ''];
    });
    exportToExcelXML(`davomat_${selectedGroup?.name || 'guruh'}.xls`, 'Davomat', headers, rows);
    showToast('Davomat hisoboti Excel formatida yuklab olindi!');
  };
  const activeQrSession = useMemo(() => {
    return db.qrSessions.find(q => q.groupId === selectedGroupId && q.lessonId === selectedScheduleId && q.isActive) || null;
  }, [db.qrSessions, selectedGroupId, selectedScheduleId]);
  const handleCreateQrSession = () => {
    if (!selectedGroup || !selectedLesson) return;
    const code = `QR-${Math.random().toString(36).substring(2, 6).toUpperCase()}-${Date.now().toString().slice(-3)}`;
    const nowMs = Date.now();
    const expMs = nowMs + qrDurationMin * 60 * 1000;
    const newSession = {
      id: generateId('qrs'),
      sessionCode: code,
      lessonId: selectedLesson.id,
      groupId: selectedGroup.id,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(expMs).toISOString(),
      durationMinutes: qrDurationMin,
      isActive: true,
      scannedStudentIds: []
    };
    onUpdateDB(prev => ({
      ...prev,
      qrSessions: [...prev.qrSessions.map(q => q.groupId === selectedGroup.id ? {
        ...q,
        isActive: false
      } : q), newSession]
    }));
    setManualSessionInput(code);
    showToast(`QR davomat sessiyasi yaratildi! Kod: ${code}`);
  };
  const handleCloseQrSession = sessionId => {
    onUpdateDB(prev => ({
      ...prev,
      qrSessions: prev.qrSessions.map(q => q.id === sessionId ? {
        ...q,
        isActive: false
      } : q)
    }));
    showToast('QR sessiya yopildi.', 'info');
  };
  const handleVerifyQrCodeAttendance = codeToVerify => {
    const cleanCode = codeToVerify.trim().toUpperCase();
    if (!cleanCode) {
      showToast('QR sessiya kodini kiriting!', 'error');
      return;
    }
    const session = db.qrSessions.find(q => q.sessionCode.toUpperCase() === cleanCode);
    if (!session) {
      showToast('Bunday QR sessiya kodi topilmadi!', 'error');
      return;
    }
    if (!session.isActive) {
      showToast('Ushbu QR sessiya o‘qituvchi tomonidan yopilgan!', 'error');
      return;
    }
    if (new Date(session.expiresAt).getTime() < Date.now()) {
      showToast('QR kodning amal qilish muddati tugagan!', 'error');
      return;
    }
    const grp = db.groups.find(g => g.id === session.groupId);
    if (!grp || !grp.studentIds.includes(scannerStudentId)) {
      showToast('Xatolik: Tanlangan o‘quvchi ushbu guruh a’zosi emas!', 'error');
      return;
    }
    if (session.scannedStudentIds.includes(scannerStudentId)) {
      showToast('Takroriy davomat bloklandi: Ushbu o‘quvchi mazkur QR sessiyada allaqachon ro‘yxatdan o‘tgan!', 'error');
      return;
    }
    const std = db.students.find(s => s.id === scannerStudentId);
    handleMarkStatus(scannerStudentId, 'Keldi', `QR sessiya (${session.sessionCode}) orqali tasdiqlandi`, 'qr');
    onUpdateDB(prev => ({
      ...prev,
      qrSessions: prev.qrSessions.map(q => q.id === session.id ? {
        ...q,
        scannedStudentIds: [...q.scannedStudentIds, scannerStudentId]
      } : q)
    }));
    showToast(`QR davomat muvaffaqiyatli! ${std?.firstName} ${std?.lastName} — "Keldi" deb belgilandi.`);
  };
  const toggleCamera = async () => {
    if (cameraActive) {
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject;
        stream.getTracks().forEach(t => t.stop());
      }
      setCameraActive(false);
      return;
    }
    try {
      setCameraError('');
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'environment'
          }
        });
        setCameraActive(true);
        setTimeout(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
        }, 100);
      } else {
        setCameraError('Brauzer muhitida kamera API ruxsati cheklangan. Quyidagi qo‘lda kod kiritish maydonidan foydalaning.');
      }
    } catch {
      setCameraError('Kamera ruxsati berilmadi yoki qurilmada kamera topilmadi. Sessiya kodini qo‘lda kiriting.');
    }
  };
  const groupAttSummary = useMemo(() => {
    return calculateAttendancePercentage(db.attendance.filter(a => a.groupId === selectedGroupId));
  }, [db.attendance, selectedGroupId]);
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", {
    className: "flex flex-wrap items-center gap-2"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setSubTab('journal'),
    className: `px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${subTab === 'journal' ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}`
  }, React.createElement(CheckSquare, {
    className: "w-4 h-4"
  }), " Standart Davomat Jurnali"), React.createElement("button", {
    type: "button",
    onClick: () => setSubTab('qr'),
    className: `px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${subTab === 'qr' ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}`
  }, React.createElement(QrCode, {
    className: "w-4 h-4"
  }), " QR Davomat Tizimi")), React.createElement("div", {
    className: "flex flex-wrap items-center gap-2"
  }, React.createElement("select", {
    value: selectedGroupId,
    onChange: e => setSelectedGroupId(e.target.value),
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold"
  }, availableGroups.map(g => React.createElement("option", {
    key: g.id,
    value: g.id
  }, g.name))), React.createElement("select", {
    value: selectedScheduleId,
    onChange: e => setSelectedScheduleId(e.target.value),
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  }, groupSchedules.map(s => React.createElement("option", {
    key: s.id,
    value: s.id
  }, s.date, " (", s.startTime, "\u2013", s.endTime, ")"))))), subTab === 'journal' ? React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
  }, React.createElement("div", {
    className: "p-4 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-900/40"
  }, React.createElement("div", null, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, selectedGroup?.name, " \u2014 Dars sanasi: ", selectedLesson?.date || '29.11.2026'), React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "Formula: (Keldi + Kechikdi) / belgilangan darslar \xD7 100 \u2022 Guruh o\u2018rtacha davomati: ", React.createElement("strong", {
    className: "text-emerald-600"
  }, groupAttSummary.percent, "%"))), React.createElement("div", {
    className: "flex items-center gap-2"
  }, React.createElement("button", {
    type: "button",
    onClick: handleExportAttendanceExcel,
    className: "px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1 hover:bg-white dark:hover:bg-slate-700"
  }, React.createElement(FileSpreadsheet, {
    className: "w-3.5 h-3.5 text-emerald-600"
  }), " Excel eksport"), currentUser.role !== 'student' && React.createElement("button", {
    type: "button",
    onClick: handleMarkAllPresent,
    className: "px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
  }, "Barchani \u201CKeldi\u201D deb belgilash"))), React.createElement("div", {
    className: "overflow-x-auto"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
  }, React.createElement("tr", null, React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "O\u2018quvchi"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Umumiy davomati"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Joriy dars holati"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Holatni belgilash"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Izoh"))), React.createElement("tbody", {
    className: "divide-y divide-slate-200 dark:divide-slate-700"
  }, groupStudents.map(std => {
    const rec = getStudentAttendanceForLesson(std.id);
    const currentStatus = rec?.status || 'Belgilanmagan';
    const stdOverall = calculateAttendancePercentage(db.attendance.filter(a => a.studentId === std.id));
    return React.createElement("tr", {
      key: std.id,
      className: "hover:bg-slate-50/70 dark:hover:bg-slate-700/30"
    }, React.createElement("td", {
      className: "px-4 py-3 font-bold text-slate-900 dark:text-white"
    }, std.firstName, " ", std.lastName, React.createElement("div", {
      className: "text-[11px] font-normal text-slate-400"
    }, std.phone)), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("span", {
      className: "font-bold text-indigo-600"
    }, stdOverall.percent, "%"), React.createElement("span", {
      className: "text-slate-400 ml-1"
    }, "(", stdOverall.presentCount, "/", stdOverall.markedCount, ")")), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement(Badge, {
      variant: getStatusVariant(currentStatus)
    }, currentStatus), rec?.markedVia === 'qr' && React.createElement("span", {
      className: "ml-1.5 text-[10px] text-indigo-500 font-semibold"
    }, "[QR]")), React.createElement("td", {
      className: "px-4 py-3"
    }, currentUser.role === 'student' ? React.createElement("span", {
      className: "text-slate-400"
    }, "Faqat o\u2018qituvchi belgilaydi") : React.createElement("div", {
      className: "flex flex-wrap gap-1"
    }, ['Keldi', 'Kechikdi', 'Kelmadi', 'Sababli kelmadi', 'Belgilanmagan'].map(st => React.createElement("button", {
      key: st,
      type: "button",
      onClick: () => handleMarkStatus(std.id, st),
      className: `px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all ${currentStatus === st ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100'}`
    }, st)))), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("input", {
      type: "text",
      disabled: currentUser.role === 'student',
      value: rec?.comment || '',
      onChange: e => handleMarkStatus(std.id, currentStatus, e.target.value),
      placeholder: "Izoh yozish...",
      className: "px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs w-44"
    })));
  }))))) : React.createElement("div", {
    className: "space-y-4"
  }, React.createElement("div", {
    className: "p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5"
  }, React.createElement(Info, {
    className: "w-4 h-4 shrink-0 mt-0.5"
  }), React.createElement("div", null, React.createElement("strong", null, "Texnik eslatma (LocalStorage QR Demo):"), " QR sessiya bir xil brauzer lokal ma\u2019lumotlar bazasida to\u2018liq ishlaydi. Turli telefon qurilmalari o\u2018rtasida real vaqtda sinxronlash uchun kelajakda markaziy backend (masalan, Supabase / REST API) ulanishi talab etiladi.")), React.createElement("div", {
    className: "grid grid-cols-1 lg:grid-cols-2 gap-6"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-6 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4"
  }, React.createElement("div", {
    className: "flex items-center justify-between"
  }, React.createElement("div", null, React.createElement(Badge, {
    variant: "primary"
  }, "O\u2018qituvchi paneli"), React.createElement("h3", {
    className: "text-base font-bold text-slate-900 dark:text-white mt-1"
  }, "QR Davomat Sessiyasini Yaratish")), React.createElement(QrCode, {
    className: "w-6 h-6 text-indigo-600"
  })), React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Guruh"), React.createElement("div", {
    className: "px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 font-bold"
  }, selectedGroup?.name)), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Dars"), React.createElement("div", {
    className: "px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 font-bold"
  }, selectedLesson?.date)), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Amal qilish muddati"), React.createElement("select", {
    value: qrDurationMin,
    onChange: e => setQrDurationMin(parseInt(e.target.value, 10)),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: 5
  }, "5 daqiqa"), React.createElement("option", {
    value: 10
  }, "10 daqiqa"), React.createElement("option", {
    value: 15
  }, "15 daqiqa"), React.createElement("option", {
    value: 30
  }, "30 daqiqa")))), currentUser.role !== 'student' && React.createElement("button", {
    type: "button",
    onClick: handleCreateQrSession,
    className: "w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm"
  }, "Yangi QR Sessiya Yaratish va Ekranga Chiqarish"), activeQrSession ? React.createElement("div", {
    className: "p-5 rounded-2xl bg-slate-50 dark:bg-slate-900 border-2 border-indigo-500/40 text-center space-y-3"
  }, React.createElement("div", {
    className: "inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold"
  }, React.createElement("span", {
    className: "w-2 h-2 rounded-full bg-emerald-500 animate-ping"
  }), " Faol QR Sessiya"), React.createElement("div", null, React.createElement(QRCodeSVG, {
    value: JSON.stringify({
      sessionId: activeQrSession.id,
      code: activeQrSession.sessionCode,
      lessonId: activeQrSession.lessonId,
      groupId: activeQrSession.groupId,
      expiresAt: activeQrSession.expiresAt
    }),
    size: 180
  })), React.createElement("div", {
    className: "text-xs space-y-1"
  }, React.createElement("div", null, "Sessiya kodi: ", React.createElement("strong", {
    className: "text-base font-mono text-indigo-600 dark:text-indigo-400"
  }, activeQrSession.sessionCode)), React.createElement("div", {
    className: "text-slate-500"
  }, "Lesson ID: ", activeQrSession.lessonId, " \u2022 Group ID: ", activeQrSession.groupId, " \u2022 Ro\u2018yxatdan o\u2018tdi: ", React.createElement("strong", null, activeQrSession.scannedStudentIds.length, " nafar"))), currentUser.role !== 'student' && React.createElement("button", {
    type: "button",
    onClick: () => handleCloseQrSession(activeQrSession.id),
    className: "px-4 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold"
  }, "Sessiyani yopish")) : React.createElement("div", {
    className: "p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-400"
  }, "Joriy guruh va dars uchun faol QR sessiya yo\u2018q. Yuqoridagi tugma orqali yarating.")), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-6 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4"
  }, React.createElement("div", {
    className: "flex items-center justify-between"
  }, React.createElement("div", null, React.createElement(Badge, {
    variant: "success"
  }, "O\u2018quvchi skaneri va tekshiruv"), React.createElement("h3", {
    className: "text-base font-bold text-slate-900 dark:text-white mt-1"
  }, "QR Skanerlash yoki Kod Kiritish")), React.createElement(Camera, {
    className: "w-6 h-6 text-emerald-600"
  })), React.createElement("div", {
    className: "space-y-3 text-xs"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Tekshirilayotgan o\u2018quvchi (Demo simulyatsiya uchun)"), React.createElement("select", {
    value: scannerStudentId,
    disabled: currentUser.role === 'student',
    onChange: e => setScannerStudentId(e.target.value),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.students.slice(0, 15).map(s => {
    const inGroup = selectedGroup?.studentIds.includes(s.id);
    return React.createElement("option", {
      key: s.id,
      value: s.id
    }, s.firstName, " ", s.lastName, " (", inGroup ? selectedGroup?.name + ' a’zosi' : 'Boshqa guruh', ")");
  }))), React.createElement("div", {
    className: "p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3"
  }, React.createElement("div", {
    className: "flex items-center justify-between"
  }, React.createElement("span", {
    className: "font-semibold"
  }, "1-usul: Kamera orqali QR skanerlash"), React.createElement("button", {
    type: "button",
    onClick: toggleCamera,
    className: "px-3 py-1.5 rounded-xl bg-slate-800 text-white font-semibold"
  }, cameraActive ? 'Kamerani o‘chirish' : 'Kamerani yoqish')), cameraActive && React.createElement("div", {
    className: "space-y-2 text-center"
  }, React.createElement("video", {
    ref: videoRef,
    autoPlay: true,
    playsInline: true,
    className: "w-full h-44 bg-black rounded-xl object-cover"
  }), activeQrSession && React.createElement("button", {
    type: "button",
    onClick: () => handleVerifyQrCodeAttendance(activeQrSession.sessionCode),
    className: "px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold"
  }, "Kameradagi faol QR kodni tasdiqlash (", activeQrSession.sessionCode, ")")), cameraError && React.createElement("div", {
    className: "text-amber-600 dark:text-amber-400 text-[11px]"
  }, cameraError)), React.createElement("div", {
    className: "p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2.5"
  }, React.createElement("div", {
    className: "font-semibold"
  }, "2-usul: Sessiya kodini qo\u2018lda kiritish"), React.createElement("div", {
    className: "flex gap-2"
  }, React.createElement("input", {
    type: "text",
    value: manualSessionInput,
    onChange: e => setManualSessionInput(e.target.value),
    placeholder: "Masalan: QR-A1B2-999",
    className: "flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
  }), React.createElement("button", {
    type: "button",
    onClick: () => handleVerifyQrCodeAttendance(manualSessionInput),
    className: "px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
  }, "Davomatni tasdiqlash"))))))));
};
const HomeworkView = ({
  db,
  currentUser,
  onUpdateDB,
  showToast
}) => {
  const [groupFilter, setGroupFilter] = useState('all');
  const [isHwModalOpen, setIsHwModalOpen] = useState(false);
  const [editingHw, setEditingHw] = useState(null);
  const [submitModalHw, setSubmitModalHw] = useState(null);
  const [gradeModalSub, setGradeModalSub] = useState(null);
  const [hwForm, setHwForm] = useState({
    groupId: db.groups[0]?.id || 'grp_1',
    title: '',
    description: '',
    startDate: getTodayDDMMYYYY(),
    dueDate: '05.12.2026',
    maxScore: 100,
    resourceLink: 'https://github.com/it-academy-uz'
  });
  const [subForm, setSubForm] = useState({
    textAnswer: '',
    codeAnswer: '',
    projectUrl: 'https://github.com/'
  });
  const [gradeForm, setGradeForm] = useState({
    score: 90,
    status: 'Baholangan',
    teacherComment: 'Ajoyib bajarilgan, kod arxitekturasi toza!'
  });
  const visibleHomeworks = useMemo(() => {
    return db.homework.filter(h => {
      if (currentUser.role === 'teacher' && h.teacherId !== (currentUser.linkedEntityId || 'emp_t1')) return false;
      if (currentUser.role === 'student') {
        const std = db.students.find(s => s.id === (currentUser.linkedEntityId || 'std_1'));
        if (std && h.groupId !== std.groupId) return false;
      }
      if (groupFilter !== 'all' && h.groupId !== groupFilter) return false;
      return true;
    });
  }, [db.homework, db.students, currentUser, groupFilter]);
  const handleSaveHomework = e => {
    e.preventDefault();
    if (!hwForm.title.trim()) return;
    const grp = db.groups.find(g => g.id === hwForm.groupId) || db.groups[0];
    const now = getNowTimestamp();
    if (editingHw) {
      onUpdateDB(prev => ({
        ...prev,
        homework: prev.homework.map(h => h.id === editingHw.id ? {
          ...h,
          ...hwForm,
          courseId: grp.courseId,
          updatedAt: now
        } : h)
      }));
      showToast('Uyga vazifa yangilandi!');
    } else {
      const newHw = {
        id: generateId('hw'),
        ...hwForm,
        courseId: grp.courseId,
        teacherId: grp.teacherId,
        status: 'Faol',
        createdAt: getTodayDDMMYYYY(),
        updatedAt: now,
        createdBy: currentUser.username
      };
      onUpdateDB(prev => ({
        ...prev,
        homework: [newHw, ...prev.homework],
        notifications: [{
          id: generateId('ntf'),
          type: 'Yangi uyga vazifa',
          title: `Yangi vazifa: ${newHw.title}`,
          message: `${grp.name} guruhi uchun yangi uyga vazifa yuklandi. Muddat: ${newHw.dueDate}`,
          isRead: false,
          targetModule: 'homework',
          targetRole: 'student',
          dedupKey: `hw_${newHw.id}`,
          status: 'Faol',
          createdAt: now,
          updatedAt: now,
          createdBy: currentUser.username
        }, ...prev.notifications]
      }), {
        action: 'CREATE',
        module: 'Uyga vazifalar',
        objectId: newHw.id,
        fields: 'title, groupId',
        oldVal: '-',
        newVal: newHw.title
      });
      showToast('Yangi uyga vazifa yaratildi va o‘quvchilarga bildirishnoma yuborildi!');
    }
    setIsHwModalOpen(false);
  };
  const handleStudentSubmit = e => {
    e.preventDefault();
    if (!submitModalHw) return;
    const studentId = currentUser.role === 'student' ? currentUser.linkedEntityId || 'std_1' : 'std_1';
    const isLate = parseDDMMYYYY(getTodayDDMMYYYY()) > parseDDMMYYYY(submitModalHw.dueDate);
    const now = getNowTimestamp();
    const existing = db.submissions.find(s => s.homeworkId === submitModalHw.id && s.studentId === studentId);
    onUpdateDB(prev => {
      if (existing) {
        return {
          ...prev,
          submissions: prev.submissions.map(s => s.id === existing.id ? {
            ...s,
            ...subForm,
            submittedAt: now,
            status: isLate ? 'Kech topshirilgan' : 'Topshirilgan',
            updatedAt: now
          } : s)
        };
      }
      const newSub = {
        id: generateId('sub'),
        homeworkId: submitModalHw.id,
        studentId,
        groupId: submitModalHw.groupId,
        submittedAt: now,
        ...subForm,
        score: null,
        teacherComment: '',
        status: isLate ? 'Kech topshirilgan' : 'Topshirilgan',
        createdAt: getTodayDDMMYYYY(),
        updatedAt: now,
        createdBy: currentUser.username
      };
      return {
        ...prev,
        submissions: [newSub, ...prev.submissions]
      };
    });
    showToast('Javobingiz o‘qituvchiga muvaffaqiyatli yuborildi!');
    setSubmitModalHw(null);
  };
  const handleTeacherGrade = e => {
    e.preventDefault();
    if (!gradeModalSub) return;
    const now = getNowTimestamp();
    const std = db.students.find(s => s.id === gradeModalSub.studentId);
    onUpdateDB(prev => ({
      ...prev,
      submissions: prev.submissions.map(s => s.id === gradeModalSub.id ? {
        ...s,
        score: gradeForm.score,
        status: gradeForm.status,
        teacherComment: gradeForm.teacherComment,
        updatedAt: now
      } : s),
      notifications: [{
        id: generateId('ntf'),
        type: 'Yangi uyga vazifa',
        title: 'Uyga vazifangiz baholandi!',
        message: `${std?.firstName || 'O‘quvchi'}, topshirig‘ingiz ${gradeForm.score} ball bilan baholandi. Reyting yangilandi.`,
        isRead: false,
        targetModule: 'homework',
        targetRole: 'student',
        dedupKey: `graded_${gradeModalSub.id}_${now}`,
        status: 'Faol',
        createdAt: now,
        updatedAt: now,
        createdBy: currentUser.username
      }, ...prev.notifications]
    }), {
      action: 'UPDATE',
      module: 'LMS Baholash',
      objectId: gradeModalSub.id,
      fields: 'score, status',
      oldVal: String(gradeModalSub.score ?? '-'),
      newVal: `${gradeForm.score} ball (${gradeForm.status})`
    });
    showToast('Vazifa baholandi, o‘quvchi reytingi qayta hisoblandi va bildirishnoma yuborildi!');
    setGradeModalSub(null);
  };
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", {
    className: "flex items-center gap-2"
  }, React.createElement("h2", {
    className: "text-base font-bold text-slate-900 dark:text-white"
  }, "LMS \u2014 Uyga Vazifalar va Topshiriqlar"), React.createElement("select", {
    value: groupFilter,
    onChange: e => setGroupFilter(e.target.value),
    className: "px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  }, React.createElement("option", {
    value: "all"
  }, "Barcha guruhlar"), db.groups.map(g => React.createElement("option", {
    key: g.id,
    value: g.id
  }, g.name)))), currentUser.role !== 'student' && React.createElement("button", {
    type: "button",
    onClick: () => {
      setEditingHw(null);
      setHwForm({
        groupId: db.groups[0]?.id || 'grp_1',
        title: '',
        description: '',
        startDate: getTodayDDMMYYYY(),
        dueDate: '05.12.2026',
        maxScore: 100,
        resourceLink: 'https://github.com/it-academy-uz'
      });
      setIsHwModalOpen(true);
    },
    className: "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
  }, React.createElement(Plus, {
    className: "w-4 h-4"
  }), " Uyga vazifa yaratish")), React.createElement("div", {
    className: "space-y-4"
  }, visibleHomeworks.map(hw => {
    const grp = db.groups.find(g => g.id === hw.groupId);
    const hwSubs = db.submissions.filter(s => s.homeworkId === hw.id);
    return React.createElement("div", {
      key: hw.id,
      className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4"
    }, React.createElement("div", {
      className: "flex flex-wrap items-start justify-between gap-3"
    }, React.createElement("div", null, React.createElement("div", {
      className: "flex items-center gap-2"
    }, React.createElement(Badge, {
      variant: "primary"
    }, grp?.name), React.createElement("span", {
      className: "text-xs text-slate-400"
    }, "Boshlanish: ", hw.startDate, " \u2022 Muddat: ", React.createElement("strong", null, hw.dueDate), " \u2022 Maks ball: ", React.createElement("strong", null, hw.maxScore))), React.createElement("h3", {
      className: "text-base font-bold text-slate-900 dark:text-white mt-1.5"
    }, hw.title), React.createElement("p", {
      className: "text-xs text-slate-500 dark:text-slate-400 mt-1"
    }, hw.description)), React.createElement("div", {
      className: "flex items-center gap-2"
    }, React.createElement("button", {
      type: "button",
      onClick: () => {
        setSubmitModalHw(hw);
        setSubForm({
          textAnswer: '',
          codeAnswer: '',
          projectUrl: 'https://github.com/'
        });
      },
      className: "px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
    }, "Javob yuborish"), currentUser.role !== 'student' && React.createElement("button", {
      type: "button",
      onClick: () => {
        setEditingHw(hw);
        setHwForm({
          groupId: hw.groupId,
          title: hw.title,
          description: hw.description,
          startDate: hw.startDate,
          dueDate: hw.dueDate,
          maxScore: hw.maxScore,
          resourceLink: hw.resourceLink
        });
        setIsHwModalOpen(true);
      },
      className: "px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
    }, "Tahrir"))), React.createElement("div", {
      className: "pt-3 border-t border-slate-100 dark:border-slate-700 space-y-2"
    }, React.createElement("div", {
      className: "text-xs font-bold text-slate-700 dark:text-slate-300"
    }, "Yuborilgan javoblar (", hwSubs.length, " ta):"), hwSubs.map(sub => {
      const std = db.students.find(s => s.id === sub.studentId);
      return React.createElement("div", {
        key: sub.id,
        className: "p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700 text-xs space-y-2"
      }, React.createElement("div", {
        className: "flex flex-wrap items-center justify-between gap-2"
      }, React.createElement("div", null, React.createElement("strong", {
        className: "text-slate-900 dark:text-white"
      }, std?.firstName, " ", std?.lastName), React.createElement("span", {
        className: "text-slate-400 ml-2"
      }, "(", sub.submittedAt, ")")), React.createElement("div", {
        className: "flex items-center gap-2"
      }, React.createElement(Badge, {
        variant: getStatusVariant(sub.status)
      }, sub.status), sub.score !== null && React.createElement("span", {
        className: "font-extrabold text-indigo-600"
      }, sub.score, " / ", hw.maxScore, " ball"), currentUser.role !== 'student' && React.createElement("button", {
        type: "button",
        onClick: () => {
          setGradeModalSub(sub);
          setGradeForm({
            score: sub.score ?? 85,
            status: 'Baholangan',
            teacherComment: sub.teacherComment || 'Kod tekshirildi, yaxshi natija!'
          });
        },
        className: "px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold"
      }, "Baholash"))), React.createElement("div", {
        className: "text-slate-600 dark:text-slate-300"
      }, sub.textAnswer), sub.codeAnswer && React.createElement("pre", {
        className: "p-2.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto"
      }, React.createElement("code", null, sub.codeAnswer)), React.createElement("div", {
        className: "flex flex-wrap items-center justify-between text-[11px] text-slate-500"
      }, React.createElement("span", null, "GitHub / Loyiha: ", React.createElement("strong", {
        className: "text-indigo-500"
      }, sub.projectUrl)), sub.teacherComment && React.createElement("span", null, "O\u2018qituvchi izohi: ", React.createElement("strong", null, sub.teacherComment))));
    })));
  })), React.createElement(Modal, {
    isOpen: isHwModalOpen,
    onClose: () => setIsHwModalOpen(false),
    title: editingHw ? 'Uyga vazifani tahrirlash' : 'Yangi uyga vazifa yaratish'
  }, React.createElement("form", {
    onSubmit: handleSaveHomework,
    className: "space-y-4 text-xs"
  }, React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 gap-3.5"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Guruh *"), React.createElement("select", {
    value: hwForm.groupId,
    onChange: e => setHwForm({
      ...hwForm,
      groupId: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.groups.map(g => React.createElement("option", {
    key: g.id,
    value: g.id
  }, g.name)))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Maksimal ball"), React.createElement("input", {
    type: "number",
    min: 10,
    max: 100,
    value: hwForm.maxScore,
    onChange: e => setHwForm({
      ...hwForm,
      maxScore: parseInt(e.target.value || '100', 10)
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Boshlanish sanasi"), React.createElement("input", {
    type: "text",
    value: hwForm.startDate,
    onChange: e => setHwForm({
      ...hwForm,
      startDate: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Topshirish muddati (Deadline)"), React.createElement("input", {
    type: "text",
    value: hwForm.dueDate,
    onChange: e => setHwForm({
      ...hwForm,
      dueDate: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Sarlavha *"), React.createElement("input", {
    type: "text",
    required: true,
    value: hwForm.title,
    onChange: e => setHwForm({
      ...hwForm,
      title: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Vazifa tavsifi *"), React.createElement("textarea", {
    rows: 3,
    required: true,
    value: hwForm.description,
    onChange: e => setHwForm({
      ...hwForm,
      description: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Resurs havolasi"), React.createElement("input", {
    type: "text",
    value: hwForm.resourceLink,
    onChange: e => setHwForm({
      ...hwForm,
      resourceLink: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsHwModalOpen(false),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "submit",
    className: "px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold"
  }, "Saqlash")))), React.createElement(Modal, {
    isOpen: !!submitModalHw,
    onClose: () => setSubmitModalHw(null),
    title: `Topshiriqqa javob yuborish: ${submitModalHw?.title}`
  }, React.createElement("form", {
    onSubmit: handleStudentSubmit,
    className: "space-y-4 text-xs"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Matnli javob *"), React.createElement("textarea", {
    rows: 2,
    required: true,
    value: subForm.textAnswer,
    onChange: e => setSubForm({
      ...subForm,
      textAnswer: e.target.value
    }),
    placeholder: "Bajarilgan ish haqida qisqacha ma\u2019lumot...",
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Kod namunasi (Xavfsiz matn sifatida saqlanadi, ishga tushirilmaydi)"), React.createElement("textarea", {
    rows: 4,
    value: subForm.codeAnswer,
    onChange: e => setSubForm({
      ...subForm,
      codeAnswer: e.target.value
    }),
    placeholder: "const App = () => { ... }",
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-900 text-slate-100 font-mono"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "GitHub yoki loyiha havolasi"), React.createElement("input", {
    type: "text",
    value: subForm.projectUrl,
    onChange: e => setSubForm({
      ...subForm,
      projectUrl: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setSubmitModalHw(null),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "submit",
    className: "px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold"
  }, "Yuborish")))), React.createElement(Modal, {
    isOpen: !!gradeModalSub,
    onClose: () => setGradeModalSub(null),
    title: "O\u2018quvchi javobini baholash",
    maxWidth: "max-w-md"
  }, React.createElement("form", {
    onSubmit: handleTeacherGrade,
    className: "space-y-4 text-xs"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Ball (0 \u2013 100) *"), React.createElement("input", {
    type: "number",
    min: 0,
    max: 100,
    required: true,
    value: gradeForm.score,
    onChange: e => setGradeForm({
      ...gradeForm,
      score: Math.min(100, Math.max(0, parseInt(e.target.value || '0', 10)))
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Holati"), React.createElement("select", {
    value: gradeForm.status,
    onChange: e => setGradeForm({
      ...gradeForm,
      status: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "Baholangan"
  }, "Baholangan"), React.createElement("option", {
    value: "Qayta ishlash kerak"
  }, "Qayta ishlash kerak"), React.createElement("option", {
    value: "Tekshirilmoqda"
  }, "Tekshirilmoqda"))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "O\u2018qituvchi izohi"), React.createElement("textarea", {
    rows: 3,
    value: gradeForm.teacherComment,
    onChange: e => setGradeForm({
      ...gradeForm,
      teacherComment: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setGradeModalSub(null),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "submit",
    className: "px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold"
  }, "Bahoni saqlash")))));
};
const ExamsView = ({
  db,
  currentUser,
  onUpdateDB,
  showToast
}) => {
  const [selectedExamId, setSelectedExamId] = useState(db.exams[0]?.id || 'ex_1');
  const [isExamModalOpen, setIsExamModalOpen] = useState(false);
  const [examForm, setExamForm] = useState({
    name: '',
    type: 'Oraliq nazorat',
    groupId: db.groups[0]?.id || 'grp_1',
    date: getTodayDDMMYYYY(),
    maxScore: 100,
    passingScore: 60,
    description: ''
  });
  const selectedExam = db.exams.find(e => e.id === selectedExamId) || db.exams[0];
  const examGroup = db.groups.find(g => g.id === selectedExam?.groupId);
  const examStudents = db.students.filter(s => examGroup?.studentIds.includes(s.id));
  const handleCreateExam = e => {
    e.preventDefault();
    if (!examForm.name.trim()) return;
    const grp = db.groups.find(g => g.id === examForm.groupId) || db.groups[0];
    const newExam = {
      id: generateId('ex'),
      name: examForm.name,
      type: examForm.type,
      courseId: grp.courseId,
      groupId: grp.id,
      teacherId: grp.teacherId,
      date: examForm.date,
      maxScore: examForm.maxScore,
      passingScore: examForm.passingScore,
      description: examForm.description,
      status: 'Faol',
      createdAt: getTodayDDMMYYYY(),
      updatedAt: getNowTimestamp(),
      createdBy: currentUser.username
    };
    onUpdateDB(prev => ({
      ...prev,
      exams: [newExam, ...prev.exams]
    }), {
      action: 'CREATE',
      module: 'Imtihonlar',
      objectId: newExam.id,
      fields: 'name, type',
      oldVal: '-',
      newVal: newExam.name
    });
    setSelectedExamId(newExam.id);
    setIsExamModalOpen(false);
    showToast('Yangi imtihon yaratildi!');
  };
  const handleUpdateScore = (studentId, newScore, comment) => {
    if (!selectedExam) return;
    const clamped = Math.min(selectedExam.maxScore, Math.max(0, newScore));
    const pct = Math.round(clamped / Math.max(1, selectedExam.maxScore) * 100);
    const passed = clamped >= selectedExam.passingScore;
    const now = getNowTimestamp();
    const existing = db.examResults.find(er => er.examId === selectedExam.id && er.studentId === studentId);
    onUpdateDB(prev => {
      if (existing) {
        return {
          ...prev,
          examResults: prev.examResults.map(er => er.id === existing.id ? {
            ...er,
            score: clamped,
            percentage: pct,
            passed,
            comment: comment !== undefined ? comment : er.comment,
            status: passed ? 'O‘tdi' : 'O‘tmadi',
            updatedAt: now
          } : er)
        };
      }
      const newRes = {
        id: generateId('exr'),
        examId: selectedExam.id,
        studentId,
        groupId: selectedExam.groupId,
        score: clamped,
        percentage: pct,
        passed,
        comment: comment || (passed ? 'Imtihondan muvaffaqiyatli o‘tdi' : 'Qayta topshirish tavsiya etiladi'),
        status: passed ? 'O‘tdi' : 'O‘tmadi',
        createdAt: getTodayDDMMYYYY(),
        updatedAt: now,
        createdBy: currentUser.username
      };
      return {
        ...prev,
        examResults: [...prev.examResults, newRes]
      };
    });
  };
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", {
    className: "flex flex-wrap items-center gap-2"
  }, React.createElement("h2", {
    className: "text-base font-bold text-slate-900 dark:text-white"
  }, "Imtihonlar va Baholash"), React.createElement("select", {
    value: selectedExamId,
    onChange: e => setSelectedExamId(e.target.value),
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold"
  }, db.exams.map(ex => React.createElement("option", {
    key: ex.id,
    value: ex.id
  }, ex.name, " (", ex.type, ")")))), currentUser.role !== 'student' && React.createElement("button", {
    type: "button",
    onClick: () => setIsExamModalOpen(true),
    className: "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
  }, React.createElement(Plus, {
    className: "w-4 h-4"
  }), " Yangi imtihon yaratish")), selectedExam && React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
  }, React.createElement("div", {
    className: "p-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/40 flex flex-wrap items-center justify-between gap-2"
  }, React.createElement("div", null, React.createElement("div", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, selectedExam.name), React.createElement("div", {
    className: "text-xs text-slate-500"
  }, "Tur: ", React.createElement("strong", null, selectedExam.type), " \u2022 Sana: ", React.createElement("strong", null, selectedExam.date), " \u2022 Maks ball: ", React.createElement("strong", null, selectedExam.maxScore), " \u2022 O\u2018tish bali: ", React.createElement("strong", null, selectedExam.passingScore))), React.createElement(Badge, {
    variant: "info"
  }, examStudents.length, " nafar o\u2018quvchi")), React.createElement("div", {
    className: "overflow-x-auto"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
  }, React.createElement("tr", null, React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "O\u2018quvchi"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "To\u2018plagan ball"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Foiz (%)"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Natija"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Izoh"))), React.createElement("tbody", {
    className: "divide-y divide-slate-200 dark:divide-slate-700"
  }, examStudents.map(std => {
    if (currentUser.role === 'student' && std.id !== (currentUser.linkedEntityId || 'std_1')) return null;
    const res = db.examResults.find(er => er.examId === selectedExam.id && er.studentId === std.id);
    return React.createElement("tr", {
      key: std.id
    }, React.createElement("td", {
      className: "px-4 py-3 font-bold text-slate-900 dark:text-white"
    }, std.firstName, " ", std.lastName), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("input", {
      type: "number",
      min: 0,
      max: selectedExam.maxScore,
      disabled: currentUser.role === 'student',
      value: res?.score ?? 0,
      onChange: e => handleUpdateScore(std.id, parseInt(e.target.value || '0', 10)),
      className: "w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
    })), React.createElement("td", {
      className: "px-4 py-3 font-bold text-indigo-600"
    }, res?.percentage ?? 0, "%"), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement(Badge, {
      variant: res?.passed ? 'success' : 'danger'
    }, res?.passed ? 'O‘tdi' : 'O‘tmadi')), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("input", {
      type: "text",
      disabled: currentUser.role === 'student',
      value: res?.comment || '',
      onChange: e => handleUpdateScore(std.id, res?.score ?? 75, e.target.value),
      placeholder: "Izoh...",
      className: "w-full max-w-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
    })));
  }))))), React.createElement(Modal, {
    isOpen: isExamModalOpen,
    onClose: () => setIsExamModalOpen(false),
    title: "Yangi imtihon yaratish",
    maxWidth: "max-w-lg"
  }, React.createElement("form", {
    onSubmit: handleCreateExam,
    className: "space-y-4 text-xs"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Imtihon nomi *"), React.createElement("input", {
    type: "text",
    required: true,
    value: examForm.name,
    onChange: e => setExamForm({
      ...examForm,
      name: e.target.value
    }),
    placeholder: "Masalan: FE-101 React & TypeScript Yakuniy Imtihon",
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", {
    className: "grid grid-cols-2 gap-3"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Imtihon turi"), React.createElement("select", {
    value: examForm.type,
    onChange: e => setExamForm({
      ...examForm,
      type: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "Oraliq nazorat"
  }, "Oraliq nazorat"), React.createElement("option", {
    value: "Yakuniy imtihon"
  }, "Yakuniy imtihon"), React.createElement("option", {
    value: "Amaliy topshiriq"
  }, "Amaliy topshiriq"), React.createElement("option", {
    value: "Test"
  }, "Test"), React.createElement("option", {
    value: "Loyiha himoyasi"
  }, "Loyiha himoyasi"))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Guruh"), React.createElement("select", {
    value: examForm.groupId,
    onChange: e => setExamForm({
      ...examForm,
      groupId: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.groups.map(g => React.createElement("option", {
    key: g.id,
    value: g.id
  }, g.name)))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Maksimal ball"), React.createElement("input", {
    type: "number",
    value: examForm.maxScore,
    onChange: e => setExamForm({
      ...examForm,
      maxScore: parseInt(e.target.value || '100', 10)
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "O\u2018tish bali"), React.createElement("input", {
    type: "number",
    value: examForm.passingScore,
    onChange: e => setExamForm({
      ...examForm,
      passingScore: parseInt(e.target.value || '60', 10)
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }))), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsExamModalOpen(false),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "submit",
    className: "px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold"
  }, "Yaratish")))));
};
const RatingView = ({
  db,
  currentUser
}) => {
  const [groupFilter, setGroupFilter] = useState('');
  const [courseFilter, setCourseFilter] = useState('');
  const ratings = useMemo(() => calculateAllStudentRatings(db, groupFilter || undefined, courseFilter || undefined), [db, groupFilter, courseFilter]);
  const isStudentRole = currentUser.role === 'student';
  const myStudentId = currentUser.linkedEntityId || 'std_1';
  const formatPublicStudentName = std => {
    if (!isStudentRole || std.id === myStudentId) {
      return `${std.firstName} ${std.lastName}`;
    }
    return `${std.firstName} ${std.lastName[0]}.`;
  };
  const top3 = ratings.slice(0, 3);
  const myRankRow = ratings.find(r => r.student.id === myStudentId);
  return React.createElement("div", {
    className: "space-y-6"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", null, React.createElement("h2", {
    className: "text-base font-bold text-slate-900 dark:text-white"
  }, "O\u2018quvchilar Avtomatik Reytingi (0\u2013100)"), React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "Formula: Imtihon (", db.settings.ratingWeights.exam, "%) + Uyga vazifalar (", db.settings.ratingWeights.homework, "%) + Davomat (", db.settings.ratingWeights.attendance, "%)")), React.createElement("div", {
    className: "flex flex-wrap items-center gap-2"
  }, React.createElement("select", {
    value: courseFilter,
    onChange: e => setCourseFilter(e.target.value),
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  }, React.createElement("option", {
    value: ""
  }, "Barcha kurslar"), db.courses.map(c => React.createElement("option", {
    key: c.id,
    value: c.id
  }, c.name))), React.createElement("select", {
    value: groupFilter,
    onChange: e => setGroupFilter(e.target.value),
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  }, React.createElement("option", {
    value: ""
  }, "Barcha guruhlar"), db.groups.map(g => React.createElement("option", {
    key: g.id,
    value: g.id
  }, g.name))))), isStudentRole && myRankRow && React.createElement("div", {
    className: "p-4 rounded-2xl bg-indigo-600 text-white flex flex-wrap items-center justify-between gap-3 shadow-md"
  }, React.createElement("div", null, React.createElement("div", {
    className: "text-xs text-indigo-200"
  }, "Sizning joriy o\u2018rningiz:"), React.createElement("div", {
    className: "text-lg font-extrabold"
  }, "#", myRankRow.rank, "-o\u2018rin \u2014 ", myRankRow.totalRating, " ball")), React.createElement("div", {
    className: "text-xs text-indigo-100"
  }, "Maxfiylik siyosati: Boshqa o\u2018quvchilarning shaxsiy telefon raqamlari yashirilgan va familiyalari qisqartirilgan.")), React.createElement("div", {
    className: "grid grid-cols-1 md:grid-cols-3 gap-4"
  }, top3.map((row, idx) => {
    const crs = db.courses.find(c => c.id === row.student.courseId);
    const grp = db.groups.find(g => g.id === row.student.groupId);
    const medalColors = ['from-amber-400 to-amber-600 text-white', 'from-slate-300 to-slate-500 text-white', 'from-orange-400 to-orange-600 text-white'];
    return React.createElement("div", {
      key: row.student.id,
      className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border-2 border-indigo-500/30 shadow-md flex items-center justify-between"
    }, React.createElement("div", {
      className: "space-y-1"
    }, React.createElement("span", {
      className: `inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-gradient-to-r ${medalColors[idx]}`
    }, React.createElement(Award, {
      className: "w-3.5 h-3.5"
    }), " #", row.rank, "-O\u2018RIN (TOP ", idx + 1, ")"), React.createElement("div", {
      className: "text-base font-extrabold text-slate-900 dark:text-white pt-1"
    }, formatPublicStudentName(row.student)), React.createElement("div", {
      className: "text-xs text-slate-500"
    }, grp?.name, " \u2022 ", crs?.name)), React.createElement("div", {
      className: "text-right"
    }, React.createElement("div", {
      className: "text-2xl font-black text-indigo-600 dark:text-indigo-400"
    }, row.totalRating), React.createElement("div", {
      className: "text-[11px] text-slate-400"
    }, "umumiy ball")));
  })), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
  }, React.createElement("div", {
    className: "overflow-x-auto"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
  }, React.createElement("tr", null, React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "O\u2018rin"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "O\u2018quvchi"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Kurs va Guruh"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Imtihon (", db.settings.ratingWeights.exam, "%)"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Vazifalar (", db.settings.ratingWeights.homework, "%)"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Davomat (", db.settings.ratingWeights.attendance, "%)"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Yakuniy Reyting"))), React.createElement("tbody", {
    className: "divide-y divide-slate-200 dark:divide-slate-700"
  }, ratings.map(r => {
    const grp = db.groups.find(g => g.id === r.student.groupId);
    const crs = db.courses.find(c => c.id === r.student.courseId);
    const isMe = r.student.id === myStudentId;
    return React.createElement("tr", {
      key: r.student.id,
      className: `${isMe && isStudentRole ? 'bg-indigo-50/70 dark:bg-indigo-950/40' : 'hover:bg-slate-50/70 dark:hover:bg-slate-700/30'}`
    }, React.createElement("td", {
      className: "px-4 py-3 font-extrabold text-slate-700 dark:text-slate-200"
    }, "#", r.rank), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("div", {
      className: "font-bold text-slate-900 dark:text-white"
    }, formatPublicStudentName(r.student), isMe && isStudentRole && React.createElement(Badge, {
      variant: "primary",
      className: "ml-2"
    }, "Siz")), !isStudentRole && React.createElement("div", {
      className: "text-[11px] text-slate-400"
    }, r.student.phone)), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("div", {
      className: "font-semibold"
    }, grp?.name), React.createElement("div", {
      className: "text-slate-400"
    }, crs?.name)), React.createElement("td", {
      className: "px-4 py-3"
    }, r.hasExam ? `${r.examPercent}%` : 'Ma’lumot yo‘q'), React.createElement("td", {
      className: "px-4 py-3"
    }, r.hasHomework ? `${r.homeworkPercent}%` : 'Ma’lumot yo‘q'), React.createElement("td", {
      className: "px-4 py-3"
    }, r.hasAttendance ? `${r.attendancePercent}%` : 'Ma’lumot yo‘q'), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("span", {
      className: "text-sm font-extrabold text-indigo-600 dark:text-indigo-400"
    }, r.totalRating, " ball"), r.isProvisional && React.createElement("span", {
      className: "ml-1.5 text-[10px] text-amber-600"
    }, "(Vaqtinchalik)")));
  }))))));
};
const CertificatesView = ({
  db,
  currentUser,
  onUpdateDB,
  showToast,
  onOpenPdf
}) => {
  const [selectedStudentId, setSelectedStudentId] = useState(currentUser.role === 'student' ? currentUser.linkedEntityId || 'std_1' : 'std_1');
  const [template, setTemplate] = useState('Modern IT');
  const [directorOverride, setDirectorOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [verifyQuery, setVerifyQuery] = useState('');
  const [verifyResult, setVerifyResult] = useState(null);
  const ratings = useMemo(() => calculateAllStudentRatings(db), [db]);
  const selectedStudent = db.students.find(s => s.id === selectedStudentId) || db.students[0];
  const studentCourse = db.courses.find(c => c.id === selectedStudent.courseId) || db.courses[0];
  const studentRating = ratings.find(r => r.student.id === selectedStudent.id);
  const attPercent = studentRating?.attendancePercent || 0;
  const finalScore = studentRating?.totalRating || 0;
  const isCourseDone = selectedStudent.status === 'Kursni tugatgan';
  const meetsAttendance = attPercent >= db.settings.minAttendanceForCert;
  const meetsScore = finalScore >= db.settings.minScoreForCert;
  const meetsCompletion = !db.settings.requireCourseCompletedForCert || isCourseDone;
  const isEligible = meetsAttendance && meetsScore && meetsCompletion;
  const handleIssueCertificate = () => {
    if (!isEligible) {
      if (currentUser.role !== 'director' || !directorOverride) {
        showToast(`Sertifikat mezonlari bajarilmagan! (Kamida davomat ${db.settings.minAttendanceForCert}%, natija ${db.settings.minScoreForCert}%). Faqat Direktor asoslangan izoh bilan istisno qila oladi.`, 'error');
        return;
      }
      if (!overrideReason.trim()) {
        showToast('Direktor istisnosi uchun asoslangan izoh kiritish majburiy!', 'error');
        return;
      }
    }
    const certNum = `ITA-2026-${String(db.certificates.length + 1).padStart(3, '0')}`;
    const now = getNowTimestamp();
    const today = getTodayDDMMYYYY();
    const newCert = {
      id: generateId('cert'),
      certificateNumber: certNum,
      studentId: selectedStudent.id,
      courseId: studentCourse.id,
      groupId: selectedStudent.groupId,
      issueDate: today,
      finalScore: Math.round(finalScore),
      attendancePercent: Math.round(attPercent),
      template,
      qrPayload: `LOCAL-VERIFY:${certNum}|STD:${selectedStudent.id}|CRS:${studentCourse.id}`,
      isDirectorOverride: !isEligible && directorOverride,
      overrideReason: !isEligible ? overrideReason : undefined,
      status: 'Faol',
      createdAt: today,
      updatedAt: now,
      createdBy: currentUser.username
    };
    onUpdateDB(prev => ({
      ...prev,
      certificates: [newCert, ...prev.certificates],
      notifications: [{
        id: generateId('ntf'),
        type: 'Yangi sertifikat',
        title: `Yangi sertifikat: ${certNum}`,
        message: `${selectedStudent.firstName} ${selectedStudent.lastName} uchun "${studentCourse.name}" kursi sertifikati yaratildi.`,
        isRead: false,
        targetModule: 'certificates',
        targetRole: 'all',
        dedupKey: `cert_${newCert.id}`,
        status: 'Faol',
        createdAt: now,
        updatedAt: now,
        createdBy: currentUser.username
      }, ...prev.notifications]
    }), {
      action: 'CREATE',
      module: 'Sertifikatlar',
      objectId: newCert.id,
      fields: 'certificateNumber, template',
      oldVal: '-',
      newVal: `${certNum} (${selectedStudent.firstName} ${selectedStudent.lastName})`
    });
    showToast(`Sertifikat #${certNum} muvaffaqiyatli yaratildi!`);
  };
  const handleRevokeCertificate = cert => {
    onUpdateDB(prev => ({
      ...prev,
      certificates: prev.certificates.map(c => c.id === cert.id ? {
        ...c,
        status: 'Bekor qilingan',
        updatedAt: getNowTimestamp()
      } : c)
    }), {
      action: 'UPDATE',
      module: 'Sertifikatlar',
      objectId: cert.id,
      fields: 'status',
      oldVal: 'Faol',
      newVal: 'Bekor qilingan'
    });
    showToast(`Sertifikat #${cert.certificateNumber} bekor qilindi.`, 'info');
  };
  const handleVerifyLocalId = () => {
    const q = verifyQuery.trim().toUpperCase();
    if (!q) return;
    const found = db.certificates.find(c => c.certificateNumber.toUpperCase() === q || c.id.toUpperCase() === q);
    setVerifyResult(found || 'not_found');
  };
  const openCertPdf = cert => {
    const st = db.students.find(s => s.id === cert.studentId) || selectedStudent;
    const cr = db.courses.find(c => c.id === cert.courseId) || studentCourse;
    onOpenPdf({
      title: `Sertifikat — ${cert.certificateNumber}`,
      subtitle: `${db.settings.academyName} rasmiy bitiruv sertifikati`,
      type: 'certificate',
      meta: [{
        label: 'Sertifikat raqami',
        value: cert.certificateNumber
      }, {
        label: 'O‘quvchi',
        value: `${st.firstName} ${st.lastName}`
      }, {
        label: 'Kurs',
        value: cr.name
      }, {
        label: 'Yakuniy natija',
        value: `${cert.finalScore}%`
      }],
      qrValue: cert.qrPayload,
      certificateData: {
        template: cert.template,
        studentName: `${st.firstName} ${st.lastName}`,
        courseName: cr.name,
        duration: `${cr.durationMonths} oy (${cr.totalLessons} soat/dars)`,
        score: cert.finalScore,
        date: cert.issueDate,
        certNumber: cert.certificateNumber,
        directorName: db.settings.directorName,
        academyName: db.settings.academyName
      }
    });
  };
  const visibleCertificates = useMemo(() => {
    if (currentUser.role === 'student') {
      return db.certificates.filter(c => c.studentId === (currentUser.linkedEntityId || 'std_1'));
    }
    return db.certificates;
  }, [db.certificates, currentUser]);
  return React.createElement("div", {
    className: "space-y-6"
  }, currentUser.role !== 'student' && React.createElement("div", {
    className: "grid grid-cols-1 lg:grid-cols-12 gap-6"
  }, React.createElement("div", {
    className: "lg:col-span-5 bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4 text-xs"
  }, React.createElement("h2", {
    className: "text-base font-bold text-slate-900 dark:text-white"
  }, "Professional Sertifikat Generatori"), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "O\u2018quvchini tanlang"), React.createElement("select", {
    value: selectedStudentId,
    onChange: e => setSelectedStudentId(e.target.value),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-semibold"
  }, db.students.map(s => React.createElement("option", {
    key: s.id,
    value: s.id
  }, s.firstName, " ", s.lastName, " (", s.status, ")")))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1.5"
  }, "Dizayn shablonini tanlang (3 ta shablon)"), React.createElement("div", {
    className: "grid grid-cols-3 gap-2"
  }, ['Classic', 'Modern IT', 'Premium'].map(t => React.createElement("button", {
    key: t,
    type: "button",
    onClick: () => setTemplate(t),
    className: `py-2 px-3 rounded-xl font-bold border transition-all ${template === t ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700'}`
  }, t)))), React.createElement("div", {
    className: "p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2"
  }, React.createElement("div", {
    className: "font-bold text-slate-800 dark:text-slate-200"
  }, "Mezonlarga moslik tekshiruvi:"), React.createElement("div", {
    className: "flex items-center justify-between"
  }, React.createElement("span", null, "Davomat (Mezon: \u2265", db.settings.minAttendanceForCert, "%):"), React.createElement(Badge, {
    variant: meetsAttendance ? 'success' : 'danger'
  }, attPercent, "%")), React.createElement("div", {
    className: "flex items-center justify-between"
  }, React.createElement("span", null, "Yakuniy natija (Mezon: \u2265", db.settings.minScoreForCert, "%):"), React.createElement(Badge, {
    variant: meetsScore ? 'success' : 'danger'
  }, finalScore, "%")), React.createElement("div", {
    className: "flex items-center justify-between"
  }, React.createElement("span", null, "Umumiy holat:"), React.createElement(Badge, {
    variant: isEligible ? 'success' : 'warning'
  }, isEligible ? 'Tasdiqlangan' : 'Istisno talab qilinadi'))), !isEligible && currentUser.role === 'director' && React.createElement("div", {
    className: "p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-2"
  }, React.createElement("label", {
    className: "flex items-center gap-2 font-bold text-amber-800 dark:text-amber-200"
  }, React.createElement("input", {
    type: "checkbox",
    checked: directorOverride,
    onChange: e => setDirectorOverride(e.target.checked)
  }), "Direktor istisnosi orqali sertifikat berish"), directorOverride && React.createElement("input", {
    type: "text",
    value: overrideReason,
    onChange: e => setOverrideReason(e.target.value),
    placeholder: "Istisno sababini yozing (masalan: musobaqa g\u2018olibi)...",
    className: "w-full px-3 py-1.5 rounded-lg border border-amber-300 bg-white dark:bg-slate-900"
  })), React.createElement("button", {
    type: "button",
    onClick: handleIssueCertificate,
    className: "w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-sm"
  }, "Sertifikat Yaratish va Bazaga Saqlash")), React.createElement("div", {
    className: "lg:col-span-7 bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-col justify-between"
  }, React.createElement("div", {
    className: "flex items-center justify-between mb-3"
  }, React.createElement("span", {
    className: "text-xs font-bold text-slate-500 uppercase"
  }, "Jonli Ko\u2018rinish (Live Preview \u2014 ", template, ")"), React.createElement(Badge, {
    variant: "info"
  }, "Lokal QR Identifikator")), React.createElement("div", {
    className: `p-6 sm:p-8 rounded-2xl border-4 transition-all ${template === 'Classic' ? 'bg-amber-50/80 border-amber-700 text-slate-900' : template === 'Modern IT' ? 'bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 border-indigo-500 text-white' : 'bg-white border-indigo-600 text-slate-900 shadow-inner'}`
  }, React.createElement("div", {
    className: "flex items-start justify-between gap-4"
  }, React.createElement("div", null, React.createElement("div", {
    className: "text-xs font-bold uppercase tracking-widest opacity-75"
  }, db.settings.academyName), React.createElement("h3", {
    className: "text-2xl sm:text-3xl font-black mt-1"
  }, "SERTIFIKAT"), React.createElement("div", {
    className: "text-[11px] opacity-75 mt-0.5"
  }, "Shablon: ", template, " \u2022 Sana: ", getTodayDDMMYYYY())), React.createElement(QRCodeSVG, {
    value: `PREVIEW|${selectedStudent.id}|${studentCourse.id}`,
    size: 76
  })), React.createElement("div", {
    className: "my-6 py-4 border-y border-dashed border-current/20 text-center space-y-1.5"
  }, React.createElement("div", {
    className: "text-[11px] uppercase tracking-widest opacity-70"
  }, "Tasdiqlanadi:"), React.createElement("div", {
    className: "text-2xl font-extrabold text-indigo-500"
  }, selectedStudent.firstName, " ", selectedStudent.lastName), React.createElement("p", {
    className: "text-xs opacity-85 max-w-md mx-auto"
  }, "\u201C", studentCourse.name, "\u201D (", studentCourse.durationMonths, " oy) o\u2018quv kursini yakunlab, ", Math.round(finalScore), "% natija qayd etdi.")), React.createElement("div", {
    className: "flex items-center justify-between text-[11px] opacity-80"
  }, React.createElement("span", null, "Direktor: ", React.createElement("strong", null, db.settings.directorName)), React.createElement("span", null, "Lokal ID tekshiruv tizimi"))))), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs"
  }, React.createElement("div", {
    className: "flex items-center gap-2"
  }, React.createElement(Shield, {
    className: "w-4 h-4 text-indigo-600"
  }), React.createElement("span", {
    className: "font-bold"
  }, "Sertifikatni Lokal ID orqali tekshirish:"), React.createElement("span", {
    className: "text-slate-400"
  }, "(Eslatma: QR kod ommaviy veb-sayt emas, ushbu lokal CRM bazasidan tekshiradi)")), React.createElement("div", {
    className: "flex items-center gap-2"
  }, React.createElement("input", {
    type: "text",
    value: verifyQuery,
    onChange: e => setVerifyQuery(e.target.value),
    placeholder: "Masalan: ITA-2026-001",
    className: "px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono"
  }), React.createElement("button", {
    type: "button",
    onClick: handleVerifyLocalId,
    className: "px-3.5 py-1.5 rounded-xl bg-indigo-600 text-white font-semibold"
  }, "Tekshirish")), verifyResult && React.createElement("div", {
    className: "w-full pt-2"
  }, verifyResult === 'not_found' ? React.createElement("div", {
    className: "p-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200"
  }, "Bunday raqamli sertifikat topilmadi!") : React.createElement("div", {
    className: "p-2.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center justify-between"
  }, React.createElement("span", null, "Tasdiqlandi: ", React.createElement("strong", null, verifyResult.certificateNumber), " \u2022 Holati: ", React.createElement("strong", null, verifyResult.status), " \u2022 Berilgan sana: ", verifyResult.issueDate, " \u2022 Natija: ", verifyResult.finalScore, "%"), React.createElement("button", {
    type: "button",
    onClick: () => setVerifyResult(null),
    className: "text-xs underline"
  }, "Yopish")))), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
  }, React.createElement("div", {
    className: "p-4 border-b border-slate-200 dark:border-slate-700 font-bold text-sm"
  }, "Berilgan Sertifikatlar Tarixi (", visibleCertificates.length, " ta)"), React.createElement("div", {
    className: "overflow-x-auto"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
  }, React.createElement("tr", null, React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Sertifikat \u2116"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "O\u2018quvchi"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Kurs"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Shablon"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Natija / Davomat"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Berilgan sana"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Holati"), React.createElement("th", {
    className: "px-4 py-3 font-semibold text-right"
  }, "Amallar"))), React.createElement("tbody", {
    className: "divide-y divide-slate-200 dark:divide-slate-700"
  }, visibleCertificates.map(cert => {
    const st = db.students.find(s => s.id === cert.studentId);
    const cr = db.courses.find(c => c.id === cert.courseId);
    return React.createElement("tr", {
      key: cert.id
    }, React.createElement("td", {
      className: "px-4 py-3 font-mono font-bold text-indigo-600"
    }, cert.certificateNumber), React.createElement("td", {
      className: "px-4 py-3 font-bold text-slate-900 dark:text-white"
    }, st?.firstName, " ", st?.lastName), React.createElement("td", {
      className: "px-4 py-3"
    }, cr?.name), React.createElement("td", {
      className: "px-4 py-3"
    }, cert.template), React.createElement("td", {
      className: "px-4 py-3"
    }, cert.finalScore, "% / ", cert.attendancePercent, "%"), React.createElement("td", {
      className: "px-4 py-3"
    }, cert.issueDate), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement(Badge, {
      variant: getStatusVariant(cert.status)
    }, cert.status), cert.isDirectorOverride && React.createElement("span", {
      className: "ml-1 text-[10px] text-amber-600"
    }, "(Istisno)")), React.createElement("td", {
      className: "px-4 py-3 text-right space-x-1"
    }, React.createElement("button", {
      type: "button",
      onClick: () => openCertPdf(cert),
      className: "px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold"
    }, "PDF / Chop etish"), currentUser.role !== 'student' && cert.status === 'Faol' && React.createElement("button", {
      type: "button",
      onClick: () => handleRevokeCertificate(cert),
      className: "px-2 py-1 rounded-lg bg-rose-50 text-rose-600 font-semibold"
    }, "Bekor qilish")));
  }))))));
};
const FinanceView = ({
  db,
  currentUser,
  onUpdateDB,
  showToast,
  onOpenPdf
}) => {
  const [finTab, setFinTab] = useState('overview');
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [isInvModalOpen, setIsInvModalOpen] = useState(false);
  const [isExpModalOpen, setIsExpModalOpen] = useState(false);
  const [payForm, setPayForm] = useState({
    studentId: db.students[0]?.id || 'std_1',
    invoiceId: db.invoices[0]?.id || 'inv_nov_1',
    amount: 600000,
    method: 'Naqd pul',
    period: '11.2026',
    notes: ''
  });
  const [invForm, setInvForm] = useState({
    studentId: db.students[0]?.id || 'std_1',
    period: '12.2026',
    dueDate: '05.12.2026',
    notes: 'Dekabr oyi uchun kurs to‘lovi'
  });
  const [expForm, setExpForm] = useState({
    title: '',
    category: 'Ijara',
    amount: 1000000,
    date: getTodayDDMMYYYY(),
    period: '11.2026',
    notes: ''
  });
  const [onlineProvider, setOnlineProvider] = useState('Click Demo');
  const [onlineAmount, setOnlineAmount] = useState(500000);
  const [onlineSimulatedOutcome, setOnlineSimulatedOutcome] = useState('Tasdiqlangan');
  const invoiceBalances = useMemo(() => db.invoices.map(inv => calculateInvoiceBalance(inv, db.payments)), [db.invoices, db.payments]);
  const openReceiptPdf = pay => {
    const st = db.students.find(s => s.id === pay.studentId);
    const cr = db.courses.find(c => c.id === pay.courseId);
    onOpenPdf({
      title: `TO‘LOV KVITANSIYASI — ${pay.receiptNumber}`,
      subtitle: `${db.settings.academyName} (${pay.isDemo ? 'DEMO ONLAYN TO‘LOV' : 'RASMIY KASSA KIRIM ORDERI'})`,
      type: 'receipt',
      meta: [{
        label: 'O‘quv markazi',
        value: db.settings.academyName
      }, {
        label: 'Kvitansiya raqami',
        value: pay.receiptNumber
      }, {
        label: 'O‘quvchi',
        value: st ? `${st.firstName} ${st.lastName}` : pay.studentId
      }, {
        label: 'Kurs',
        value: cr?.name || ''
      }, {
        label: 'To‘lov summasi',
        value: formatUZS(pay.amount)
      }, {
        label: 'Sana va davr',
        value: `${pay.date} (${pay.period})`
      }, {
        label: 'To‘lov turi',
        value: `${pay.method} ${pay.isDemo ? '[DEMO]' : ''}`
      }, {
        label: 'Mas’ul xodim',
        value: pay.receivedBy
      }],
      qrValue: `RECEIPT:${pay.receiptNumber}|AMT:${pay.amount}|STD:${pay.studentId}`
    });
  };
  if (currentUser.role === 'student') {
    const myStdId = currentUser.linkedEntityId || 'std_1';
    const myStudent = db.students.find(s => s.id === myStdId) || db.students[0];
    const myInvoices = invoiceBalances.filter(b => b.invoice.studentId === myStudent.id);
    const myPayments = db.payments.filter(p => p.studentId === myStudent.id);
    const myFin = calculateStudentFinancials(myStudent.id, db.invoices, db.payments);
    const handleExecuteDemoOnlinePayment = e => {
      e.preventDefault();
      if (onlineAmount <= 0) {
        showToast('To‘lov summasi 0 dan katta bo‘lishi shart!', 'error');
        return;
      }
      const targetInvoice = myInvoices[myInvoices.length - 1]?.invoice || db.invoices[0];
      const recNum = `DEMO-KV-${Date.now().toString().slice(-5)}`;
      const now = getNowTimestamp();
      const newPay = {
        id: generateId('pay'),
        receiptNumber: recNum,
        studentId: myStudent.id,
        courseId: myStudent.courseId,
        groupId: myStudent.groupId,
        invoiceId: targetInvoice.id,
        amount: Math.round(onlineAmount),
        date: getTodayDDMMYYYY(),
        period: targetInvoice.period,
        method: onlineProvider,
        receivedBy: `${onlineProvider} Adapter v1`,
        notes: `O‘quvchi kabinetidan DEMO to‘lov (${onlineSimulatedOutcome})`,
        status: onlineSimulatedOutcome,
        isDemo: true,
        createdAt: getTodayDDMMYYYY(),
        updatedAt: now,
        createdBy: currentUser.username
      };
      onUpdateDB(prev => ({
        ...prev,
        payments: [newPay, ...prev.payments]
      }), {
        action: 'PAYMENT',
        module: 'Onlayn To‘lov (DEMO)',
        objectId: newPay.id,
        fields: 'amount, method, status',
        oldVal: '0',
        newVal: `${formatUZS(newPay.amount)} (${onlineProvider} - ${onlineSimulatedOutcome})`
      });
      showToast(`Demo to‘lov bajarildi! Holati: ${onlineSimulatedOutcome}`);
    };
    return React.createElement("div", {
      className: "space-y-6"
    }, React.createElement("div", {
      className: "p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5"
    }, React.createElement(Shield, {
      className: "w-4 h-4 shrink-0 mt-0.5"
    }), React.createElement("div", null, React.createElement("strong", null, "DEMO PAYMENT MODE (Xavfsizlik kafolati):"), " Click, Payme va Uzum integratsiyalari demo adapter rejimida ishlaydi. Hech qachon haqiqiy bank karta raqami, CVV yoki PIN-kod so\u2018ralmaydi va LocalStorage'da saqlanmaydi. Demo to\u2018lovlar haqiqiy kassa tushumiga aralashtirilmaydi.")), React.createElement("div", {
      className: "grid grid-cols-1 md:grid-cols-3 gap-4"
    }, React.createElement("div", {
      className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
    }, React.createElement("div", {
      className: "text-xs text-slate-500"
    }, "Jami hisoblangan"), React.createElement("div", {
      className: "text-2xl font-extrabold text-slate-900 dark:text-white mt-1"
    }, formatUZS(myFin.totalBilled))), React.createElement("div", {
      className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
    }, React.createElement("div", {
      className: "text-xs text-slate-500"
    }, "Tasdiqlangan to\u2018lovlar"), React.createElement("div", {
      className: "text-2xl font-extrabold text-emerald-600 mt-1"
    }, formatUZS(myFin.totalPaid))), React.createElement("div", {
      className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700"
    }, React.createElement("div", {
      className: "text-xs text-slate-500"
    }, "Joriy qarzdorlik"), React.createElement("div", {
      className: "text-2xl font-extrabold text-rose-600 mt-1"
    }, formatUZS(myFin.totalDebt)))), React.createElement("div", {
      className: "grid grid-cols-1 lg:grid-cols-12 gap-6"
    }, React.createElement("div", {
      className: "lg:col-span-5 bg-white dark:bg-slate-800 p-6 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4"
    }, React.createElement("h3", {
      className: "text-base font-bold text-slate-900 dark:text-white"
    }, "Onlayn Demo To\u2018lov Amalga Oshirish"), React.createElement("form", {
      onSubmit: handleExecuteDemoOnlinePayment,
      className: "space-y-4 text-xs"
    }, React.createElement("div", null, React.createElement("label", {
      className: "block font-semibold mb-1.5"
    }, "To\u2018lov tizimi adapterini tanlang"), React.createElement("div", {
      className: "grid grid-cols-3 gap-2"
    }, ['Click Demo', 'Payme Demo', 'Uzum Demo'].map(prv => React.createElement("button", {
      key: prv,
      type: "button",
      onClick: () => setOnlineProvider(prv),
      className: `py-2.5 px-3 rounded-xl font-bold border transition-all ${onlineProvider === prv ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700'}`
    }, prv)))), React.createElement("div", null, React.createElement("label", {
      className: "block font-semibold mb-1"
    }, "To\u2018lov miqdori (butun so\u2018mda) *"), React.createElement("input", {
      type: "number",
      min: 1000,
      step: 1000,
      value: onlineAmount,
      onChange: e => setOnlineAmount(Math.max(0, parseInt(e.target.value || '0', 10))),
      className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold text-sm"
    })), React.createElement("div", null, React.createElement("label", {
      className: "block font-semibold mb-1"
    }, "Simulyatsiya natijasi holati"), React.createElement("select", {
      value: onlineSimulatedOutcome,
      onChange: e => setOnlineSimulatedOutcome(e.target.value),
      className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
    }, React.createElement("option", {
      value: "Tasdiqlangan"
    }, "Muvaffaqiyatli (Tasdiqlangan)"), React.createElement("option", {
      value: "Kutilmoqda"
    }, "Kutilmoqda"), React.createElement("option", {
      value: "Muvaffaqiyatsiz"
    }, "Muvaffaqiyatsiz"), React.createElement("option", {
      value: "Bekor qilingan"
    }, "Bekor qilingan"))), React.createElement("button", {
      type: "submit",
      className: "w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm"
    }, onlineProvider, " orqali ", formatUZS(onlineAmount), " to\u2018lash"))), React.createElement("div", {
      className: "lg:col-span-7 bg-white dark:bg-slate-800 p-6 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4"
    }, React.createElement("h3", {
      className: "text-base font-bold text-slate-900 dark:text-white"
    }, "Mening To\u2018lovlarim va Kvitansiyalarim"), React.createElement("div", {
      className: "space-y-2.5"
    }, myPayments.map(p => React.createElement("div", {
      key: p.id,
      className: "p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs"
    }, React.createElement("div", null, React.createElement("div", {
      className: "font-bold text-slate-900 dark:text-white"
    }, p.receiptNumber, " \u2014 ", formatUZS(p.amount), p.isDemo && React.createElement(Badge, {
      variant: "warning",
      className: "ml-2"
    }, "DEMO")), React.createElement("div", {
      className: "text-slate-500"
    }, p.date, " \u2022 ", p.method, " \u2022 Davr: ", p.period)), React.createElement("div", {
      className: "flex items-center gap-2"
    }, React.createElement(Badge, {
      variant: getStatusVariant(p.status)
    }, p.status), React.createElement("button", {
      type: "button",
      onClick: () => openReceiptPdf(p),
      className: "px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold flex items-center gap-1"
    }, React.createElement(Receipt, {
      className: "w-3.5 h-3.5"
    }), " PDF Kvitansiya"))))))));
  }
  const confirmedRealPayments = db.payments.filter(p => p.status === 'Tasdiqlangan' && !p.isDemo);
  const refundedRealPayments = db.payments.filter(p => p.status === 'Qaytarilgan' && !p.isDemo);
  const demoPayments = db.payments.filter(p => p.isDemo);
  const totalRevenue = Math.max(0, confirmedRealPayments.reduce((s, p) => s + p.amount, 0) - refundedRealPayments.reduce((s, p) => s + p.amount, 0));
  const totalExpenses = db.expenses.filter(e => e.status === 'Tasdiqlangan').reduce((s, e) => s + e.amount, 0);
  const netCashFlow = totalRevenue - totalExpenses;
  const totalDebtAll = invoiceBalances.reduce((s, b) => s + b.debt, 0);
  const totalOverpaymentAll = invoiceBalances.reduce((s, b) => s + b.overpayment, 0);
  const handleAcceptPayment = e => {
    e.preventDefault();
    if (payForm.amount <= 0) {
      showToast('To‘lov summasi musbat butun son bo‘lishi kerak!', 'error');
      return;
    }
    const std = db.students.find(s => s.id === payForm.studentId) || db.students[0];
    const isDemoMethod = payForm.method.includes('Demo');
    const now = getNowTimestamp();
    const recNum = `KV-2026-${String(db.payments.length + 1).padStart(4, '0')}`;
    const newPay = {
      id: generateId('pay'),
      receiptNumber: recNum,
      studentId: std.id,
      courseId: std.courseId,
      groupId: std.groupId,
      invoiceId: payForm.invoiceId,
      amount: Math.round(payForm.amount),
      date: getTodayDDMMYYYY(),
      period: payForm.period,
      method: payForm.method,
      receivedBy: currentUser.fullName,
      notes: payForm.notes || 'Kassa orqali qabul qilindi',
      status: 'Tasdiqlangan',
      isDemo: isDemoMethod,
      createdAt: getTodayDDMMYYYY(),
      updatedAt: now,
      createdBy: currentUser.username
    };
    onUpdateDB(prev => ({
      ...prev,
      payments: [newPay, ...prev.payments]
    }), {
      action: 'PAYMENT',
      module: 'Moliya',
      objectId: newPay.id,
      fields: 'amount, method',
      oldVal: '0',
      newVal: `${formatUZS(newPay.amount)} (${std.firstName} ${std.lastName})`
    });
    showToast(`To‘lov qabul qilindi! Kvitansiya: ${recNum}`);
    setIsPayModalOpen(false);
  };
  const handleRefundOrCancelPayment = (pay, newStatus) => {
    const now = getNowTimestamp();
    onUpdateDB(prev => ({
      ...prev,
      payments: prev.payments.map(p => p.id === pay.id ? {
        ...p,
        status: newStatus,
        updatedAt: now
      } : p)
    }), {
      action: 'REFUND',
      module: 'Moliya',
      objectId: pay.id,
      fields: 'status',
      oldVal: pay.status,
      newVal: `${newStatus} (${pay.receiptNumber})`
    });
    showToast(`Tranzaksiya ${pay.receiptNumber} holati "${newStatus}" deb o‘zgartirildi va Audit logga yozildi.`, 'info');
  };
  const handleCreateInvoice = e => {
    e.preventDefault();
    const std = db.students.find(s => s.id === invForm.studentId);
    if (!std) return;
    const dup = db.invoices.find(i => i.studentId === std.id && i.courseId === std.courseId && i.period === invForm.period.trim());
    if (dup) {
      showToast(`Takroriy invoice bloklandi! ${std.firstName} ${std.lastName} uchun ${invForm.period} davriga hisob (${dup.id}) allaqachon mavjud.`, 'error');
      return;
    }
    const base = std.monthlyFee;
    const disc = std.discountType === 'percent' ? Math.round(base * std.discountValue / 100) : std.discountValue;
    const finalAmt = Math.max(0, base - disc);
    const now = getNowTimestamp();
    const newInv = {
      id: generateId('inv'),
      studentId: std.id,
      courseId: std.courseId,
      groupId: std.groupId,
      period: invForm.period.trim(),
      baseAmount: base,
      discountAmount: disc,
      finalAmount: finalAmt,
      dueDate: invForm.dueDate,
      notes: invForm.notes,
      status: 'Faol',
      createdAt: getTodayDDMMYYYY(),
      updatedAt: now,
      createdBy: currentUser.username
    };
    onUpdateDB(prev => ({
      ...prev,
      invoices: [newInv, ...prev.invoices]
    }), {
      action: 'CREATE',
      module: 'Moliya (Invoices)',
      objectId: newInv.id,
      fields: 'period, finalAmount',
      oldVal: '-',
      newVal: `${std.firstName} ${std.lastName} — ${invForm.period}`
    });
    showToast('Yangi hisob (Invoice) muvaffaqiyatli yaratildi!');
    setIsInvModalOpen(false);
  };
  const handleCreateExpense = e => {
    e.preventDefault();
    if (!expForm.title.trim() || expForm.amount <= 0) {
      showToast('Xarajat nomi va musbat summani kiriting!', 'error');
      return;
    }
    const newExp = {
      id: generateId('exp'),
      ...expForm,
      amount: Math.round(expForm.amount),
      approvedBy: currentUser.fullName,
      status: 'Tasdiqlangan',
      createdAt: getTodayDDMMYYYY(),
      updatedAt: getNowTimestamp(),
      createdBy: currentUser.username
    };
    onUpdateDB(prev => ({
      ...prev,
      expenses: [newExp, ...prev.expenses]
    }), {
      action: 'CREATE',
      module: 'Moliya (Xarajatlar)',
      objectId: newExp.id,
      fields: 'title, amount',
      oldVal: '-',
      newVal: `${newExp.title} (${formatUZS(newExp.amount)})`
    });
    showToast('Xarajat ro‘yxatga olindi!');
    setIsExpModalOpen(false);
  };
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", {
    className: "flex flex-wrap gap-1.5"
  }, [['overview', '1. Umumiy moliya'], ['payments', '2. To‘lovlar'], ['invoices', '3. Hisoblangan to‘lovlar'], ['debtors', '4. Qarzdorlik'], ['expenses', '5. Xarajatlar'], ['salaries', '6. Maoshlar'], ['discounts', '7. Chegirmalar'], ['transactions', '8. Tranzaksiyalar']].map(([key, label]) => React.createElement("button", {
    key: key,
    type: "button",
    onClick: () => setFinTab(key),
    className: `px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${finTab === key ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`
  }, label))), React.createElement("div", {
    className: "flex items-center gap-2"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsInvModalOpen(true),
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
  }, "+ Invoice yaratish"), React.createElement("button", {
    type: "button",
    onClick: () => setIsExpModalOpen(true),
    className: "px-3 py-2 rounded-xl border border-rose-200 text-rose-600 text-xs font-semibold hover:bg-rose-50"
  }, "+ Xarajat kiritish"), React.createElement("button", {
    type: "button",
    onClick: () => {
      const std = db.students[0];
      const inv = db.invoices.find(i => i.studentId === std.id) || db.invoices[0];
      setPayForm({
        studentId: std.id,
        invoiceId: inv.id,
        amount: inv.finalAmount,
        method: 'Naqd pul',
        period: inv.period,
        notes: ''
      });
      setIsPayModalOpen(true);
    },
    className: "px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
  }, "+ To\u2018lov qabul qilish"))), React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "text-xs text-slate-500"
  }, "Jami tushum (Real)"), React.createElement("div", {
    className: "text-lg font-extrabold text-emerald-600 mt-1"
  }, formatUZS(totalRevenue)), React.createElement("div", {
    className: "text-[11px] text-slate-400"
  }, "Tasdiqlangan \u2212 Qaytarilgan")), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "text-xs text-slate-500"
  }, "Jami xarajat"), React.createElement("div", {
    className: "text-lg font-extrabold text-rose-600 mt-1"
  }, formatUZS(totalExpenses)), React.createElement("div", {
    className: "text-[11px] text-slate-400"
  }, db.expenses.length, " ta xarajat hujjati")), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "text-xs text-slate-500"
  }, "Sof pul oqimi (Cash flow)"), React.createElement("div", {
    className: `text-lg font-extrabold mt-1 ${netCashFlow >= 0 ? 'text-indigo-600' : 'text-rose-600'}`
  }, formatUZS(netCashFlow)), React.createElement("div", {
    className: "text-[10px] text-slate-400"
  }, "Eslatma: Buxgalteriya sof foydasi emas")), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "text-xs text-slate-500"
  }, "Umumiy qarzdorlik"), React.createElement("div", {
    className: "text-lg font-extrabold text-rose-600 mt-1"
  }, formatUZS(totalDebtAll)), React.createElement("div", {
    className: "text-[11px] text-slate-400"
  }, "Yakuniy hisob \u2212 To\u2018lovlar")), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", {
    className: "text-xs text-slate-500"
  }, "Ortiqcha to\u2018lov / Demo"), React.createElement("div", {
    className: "text-lg font-extrabold text-sky-600 mt-1"
  }, formatUZS(totalOverpaymentAll)), React.createElement("div", {
    className: "text-[11px] text-amber-600"
  }, "Demo to\u2018lovlar: ", demoPayments.length, " ta"))), (finTab === 'overview' || finTab === 'payments' || finTab === 'transactions') && React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
  }, React.createElement("div", {
    className: "p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between"
  }, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "To\u2018lovlar va Tranzaksiyalar Jurnali (", db.payments.length, " ta)"), React.createElement("span", {
    className: "text-xs text-slate-500"
  }, "Tasdiqlangan tranzaksiyalar o\u2018chirilmaydi \u2014 faqat qaytarish/bekor qilish mumkin")), React.createElement("div", {
    className: "overflow-x-auto"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
  }, React.createElement("tr", null, React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Kvitansiya \u2116"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "O\u2018quvchi va Guruh"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Summa"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Sana / Davr"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "To\u2018lov usuli"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Holati"), React.createElement("th", {
    className: "px-4 py-3 font-semibold text-right"
  }, "Kvitansiya & Amallar"))), React.createElement("tbody", {
    className: "divide-y divide-slate-200 dark:divide-slate-700"
  }, db.payments.slice(0, 25).map(pay => {
    const st = db.students.find(s => s.id === pay.studentId);
    const grp = db.groups.find(g => g.id === pay.groupId);
    return React.createElement("tr", {
      key: pay.id
    }, React.createElement("td", {
      className: "px-4 py-3 font-mono font-bold text-indigo-600"
    }, pay.receiptNumber), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("div", {
      className: "font-bold text-slate-900 dark:text-white"
    }, st ? `${st.firstName} ${st.lastName}` : pay.studentId), React.createElement("div", {
      className: "text-slate-400"
    }, grp?.name)), React.createElement("td", {
      className: "px-4 py-3 font-extrabold text-emerald-600"
    }, formatUZS(pay.amount)), React.createElement("td", {
      className: "px-4 py-3"
    }, pay.date, " (", pay.period, ")"), React.createElement("td", {
      className: "px-4 py-3"
    }, pay.method, pay.isDemo && React.createElement(Badge, {
      variant: "warning",
      className: "ml-1.5"
    }, "DEMO")), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement(Badge, {
      variant: getStatusVariant(pay.status)
    }, pay.status)), React.createElement("td", {
      className: "px-4 py-3 text-right space-x-1"
    }, React.createElement("button", {
      type: "button",
      onClick: () => openReceiptPdf(pay),
      className: "px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300 font-semibold"
    }, "PDF Kvitansiya"), pay.status === 'Tasdiqlangan' && React.createElement("button", {
      type: "button",
      onClick: () => handleRefundOrCancelPayment(pay, 'Qaytarilgan'),
      className: "px-2 py-1 rounded-lg bg-rose-50 text-rose-600 font-semibold"
    }, "Qaytarish")));
  }))))), (finTab === 'invoices' || finTab === 'debtors') && React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
  }, React.createElement("div", {
    className: "p-4 border-b border-slate-200 dark:border-slate-700 font-bold text-sm"
  }, finTab === 'debtors' ? 'Qarzdorlik va Muddati O‘tgan Hisoblar' : 'Barcha Hisoblangan To‘lovlar (Invoices)'), React.createElement("div", {
    className: "overflow-x-auto"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
  }, React.createElement("tr", null, React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Hisob ID / Davr"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "O\u2018quvchi"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Kurs narxi"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Chegirma"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Yakuniy hisob"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "To\u2018langan"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Qarzdorlik / Ortiqcha"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Holati"))), React.createElement("tbody", {
    className: "divide-y divide-slate-200 dark:divide-slate-700"
  }, invoiceBalances.filter(b => finTab === 'debtors' ? b.debt > 0 : true).slice(0, 30).map(b => {
    const st = db.students.find(s => s.id === b.invoice.studentId);
    return React.createElement("tr", {
      key: b.invoice.id
    }, React.createElement("td", {
      className: "px-4 py-3 font-mono"
    }, b.invoice.id, " (", b.invoice.period, ")"), React.createElement("td", {
      className: "px-4 py-3 font-bold text-slate-900 dark:text-white"
    }, st?.firstName, " ", st?.lastName), React.createElement("td", {
      className: "px-4 py-3"
    }, formatUZS(b.invoice.baseAmount)), React.createElement("td", {
      className: "px-4 py-3 text-amber-600"
    }, "\u2212", formatUZS(b.invoice.discountAmount)), React.createElement("td", {
      className: "px-4 py-3 font-bold"
    }, formatUZS(b.invoice.finalAmount)), React.createElement("td", {
      className: "px-4 py-3 text-emerald-600 font-semibold"
    }, formatUZS(b.confirmedPaid)), React.createElement("td", {
      className: "px-4 py-3"
    }, b.debt > 0 ? React.createElement("span", {
      className: "font-bold text-rose-600"
    }, "Qarz: ", formatUZS(b.debt)) : b.overpayment > 0 ? React.createElement("span", {
      className: "font-bold text-sky-600"
    }, "+", formatUZS(b.overpayment)) : React.createElement("span", {
      className: "text-slate-400"
    }, "0 so\u2018m")), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement(Badge, {
      variant: getStatusVariant(b.status)
    }, b.status)));
  }))))), finTab === 'expenses' && React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
  }, React.createElement("div", {
    className: "p-4 border-b border-slate-200 dark:border-slate-700 font-bold text-sm"
  }, "Markaz Xarajatlari (", db.expenses.length, " ta)"), React.createElement("div", {
    className: "overflow-x-auto"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
  }, React.createElement("tr", null, React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Xarajat nomi"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Kategoriya"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Summa"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Sana / Davr"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Tasdiqladi"))), React.createElement("tbody", {
    className: "divide-y divide-slate-200 dark:divide-slate-700"
  }, db.expenses.map(exp => React.createElement("tr", {
    key: exp.id
  }, React.createElement("td", {
    className: "px-4 py-3 font-bold text-slate-900 dark:text-white"
  }, exp.title), React.createElement("td", {
    className: "px-4 py-3"
  }, React.createElement(Badge, {
    variant: "neutral"
  }, exp.category)), React.createElement("td", {
    className: "px-4 py-3 font-bold text-rose-600"
  }, "\u2212", formatUZS(exp.amount)), React.createElement("td", {
    className: "px-4 py-3"
  }, exp.date, " (", exp.period, ")"), React.createElement("td", {
    className: "px-4 py-3"
  }, exp.approvedBy))))))), finTab === 'salaries' && React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
  }, React.createElement("div", {
    className: "p-4 border-b border-slate-200 dark:border-slate-700 font-bold text-sm"
  }, "Xodimlar va O\u2018qituvchilar Maoshlari Hisob-Kitobi"), React.createElement("div", {
    className: "overflow-x-auto"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
  }, React.createElement("tr", null, React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Xodim"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Maosh turi"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Asosiy hisob"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "KPI Bonus"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Jami to\u2018lov"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Holati"))), React.createElement("tbody", {
    className: "divide-y divide-slate-200 dark:divide-slate-700"
  }, db.salaries.map(sal => {
    const emp = db.employees.find(e => e.id === sal.employeeId);
    return React.createElement("tr", {
      key: sal.id
    }, React.createElement("td", {
      className: "px-4 py-3 font-bold text-slate-900 dark:text-white"
    }, emp?.fullName), React.createElement("td", {
      className: "px-4 py-3"
    }, emp?.salaryType), React.createElement("td", {
      className: "px-4 py-3"
    }, formatUZS(sal.baseCalculated)), React.createElement("td", {
      className: "px-4 py-3 text-emerald-600"
    }, "+", formatUZS(sal.bonusAmount)), React.createElement("td", {
      className: "px-4 py-3 font-extrabold text-indigo-600"
    }, formatUZS(sal.totalAmount)), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement(Badge, {
      variant: getStatusVariant(sal.status)
    }, sal.status)));
  }))))), finTab === 'discounts' && React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-3 text-xs"
  }, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "Chegirmaga Ega O\u2018quvchilar Ro\u2018yxati"), React.createElement("div", {
    className: "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
  }, db.students.filter(s => s.discountValue > 0).map(s => React.createElement("div", {
    key: s.id,
    className: "p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between"
  }, React.createElement("div", null, React.createElement("div", {
    className: "font-bold text-slate-900 dark:text-white"
  }, s.firstName, " ", s.lastName), React.createElement("div", {
    className: "text-slate-500"
  }, "Bazaviy narx: ", formatUZS(s.monthlyFee))), React.createElement(Badge, {
    variant: "warning"
  }, s.discountType === 'percent' ? `${s.discountValue}% chegirma` : formatUZS(s.discountValue)))))), React.createElement(Modal, {
    isOpen: isPayModalOpen,
    onClose: () => setIsPayModalOpen(false),
    title: "To\u2018lov Qabul Qilish (To\u2018liq yoki Qisman)",
    maxWidth: "max-w-lg"
  }, React.createElement("form", {
    onSubmit: handleAcceptPayment,
    className: "space-y-4 text-xs"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "O\u2018quvchi *"), React.createElement("select", {
    value: payForm.studentId,
    onChange: e => {
      const stId = e.target.value;
      const inv = db.invoices.find(i => i.studentId === stId) || db.invoices[0];
      setPayForm({
        ...payForm,
        studentId: stId,
        invoiceId: inv.id,
        amount: inv.finalAmount,
        period: inv.period
      });
    },
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-semibold"
  }, db.students.map(s => React.createElement("option", {
    key: s.id,
    value: s.id
  }, s.firstName, " ", s.lastName, " (", s.phone, ")")))), React.createElement("div", {
    className: "grid grid-cols-2 gap-3"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "To\u2018lov summasi (so\u2018m) *"), React.createElement("input", {
    type: "number",
    min: 1000,
    required: true,
    value: payForm.amount,
    onChange: e => setPayForm({
      ...payForm,
      amount: Math.max(0, parseInt(e.target.value || '0', 10))
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-bold"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "To\u2018lov usuli"), React.createElement("select", {
    value: payForm.method,
    onChange: e => setPayForm({
      ...payForm,
      method: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "Naqd pul"
  }, "Naqd pul"), React.createElement("option", {
    value: "Bank kartasi"
  }, "Bank kartasi"), React.createElement("option", {
    value: "Bank o\u2018tkazmasi"
  }, "Bank o\u2018tkazmasi"), React.createElement("option", {
    value: "Click Demo"
  }, "Click Demo"), React.createElement("option", {
    value: "Payme Demo"
  }, "Payme Demo"), React.createElement("option", {
    value: "Uzum Demo"
  }, "Uzum Demo")))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Izoh"), React.createElement("input", {
    type: "text",
    value: payForm.notes,
    onChange: e => setPayForm({
      ...payForm,
      notes: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsPayModalOpen(false),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "submit",
    className: "px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold"
  }, "Tasdiqlash va Kvitansiya yaratish")))), React.createElement(Modal, {
    isOpen: isInvModalOpen,
    onClose: () => setIsInvModalOpen(false),
    title: "Yangi Hisob (Invoice) Yaratish",
    maxWidth: "max-w-md"
  }, React.createElement("form", {
    onSubmit: handleCreateInvoice,
    className: "space-y-4 text-xs"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "O\u2018quvchi *"), React.createElement("select", {
    value: invForm.studentId,
    onChange: e => setInvForm({
      ...invForm,
      studentId: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.students.map(s => React.createElement("option", {
    key: s.id,
    value: s.id
  }, s.firstName, " ", s.lastName)))), React.createElement("div", {
    className: "grid grid-cols-2 gap-3"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Hisob-kitob davri (MM.YYYY)"), React.createElement("input", {
    type: "text",
    required: true,
    value: invForm.period,
    onChange: e => setInvForm({
      ...invForm,
      period: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "To\u2018lov muddati"), React.createElement("input", {
    type: "text",
    required: true,
    value: invForm.dueDate,
    onChange: e => setInvForm({
      ...invForm,
      dueDate: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }))), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsInvModalOpen(false),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "submit",
    className: "px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold"
  }, "Yaratish")))), React.createElement(Modal, {
    isOpen: isExpModalOpen,
    onClose: () => setIsExpModalOpen(false),
    title: "Xarajat Kiritish",
    maxWidth: "max-w-md"
  }, React.createElement("form", {
    onSubmit: handleCreateExpense,
    className: "space-y-4 text-xs"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Xarajat nomi *"), React.createElement("input", {
    type: "text",
    required: true,
    value: expForm.title,
    onChange: e => setExpForm({
      ...expForm,
      title: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", {
    className: "grid grid-cols-2 gap-3"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Kategoriya"), React.createElement("select", {
    value: expForm.category,
    onChange: e => setExpForm({
      ...expForm,
      category: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "Ijara"
  }, "Ijara"), React.createElement("option", {
    value: "Xodimlar maoshi"
  }, "Xodimlar maoshi"), React.createElement("option", {
    value: "Reklama"
  }, "Reklama"), React.createElement("option", {
    value: "Kommunal to\u2018lovlar"
  }, "Kommunal to\u2018lovlar"), React.createElement("option", {
    value: "Internet"
  }, "Internet"), React.createElement("option", {
    value: "Jihozlar"
  }, "Jihozlar"), React.createElement("option", {
    value: "Soliq"
  }, "Soliq"), React.createElement("option", {
    value: "Boshqa"
  }, "Boshqa"))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Summa (so\u2018m) *"), React.createElement("input", {
    type: "number",
    min: 1000,
    required: true,
    value: expForm.amount,
    onChange: e => setExpForm({
      ...expForm,
      amount: Math.max(0, parseInt(e.target.value || '0', 10))
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }))), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsExpModalOpen(false),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "submit",
    className: "px-4 py-2 rounded-xl bg-rose-600 text-white font-semibold"
  }, "Saqlash")))));
};
const EmployeesAndTeachersView = ({
  db,
  currentUser,
  onUpdateDB,
  showToast
}) => {
  const [selectedEmp, setSelectedEmp] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    position: 'Frontend Mentor',
    role: 'teacher',
    phone: '+998 90 ',
    specialization: 'React, TypeScript',
    hireDate: getTodayDDMMYYYY(),
    workSchedule: 'Du-Chor-Ju 14:00-20:00',
    salaryType: 'Foizli',
    salaryAmount: 40
  });
  const handleAddEmployee = e => {
    e.preventDefault();
    if (!form.fullName.trim()) return;
    if (!isValidUzbekPhone(form.phone)) {
      showToast('Telefon formati +998 XX XXX XX XX bo‘lishi kerak!', 'error');
      return;
    }
    const newEmp = {
      id: generateId('emp'),
      ...form,
      courseIds: ['crs_1'],
      groupIds: [],
      kpiScore: 90,
      status: 'Faol',
      createdAt: getTodayDDMMYYYY(),
      updatedAt: getNowTimestamp(),
      createdBy: currentUser.username
    };
    onUpdateDB(prev => ({
      ...prev,
      employees: [...prev.employees, newEmp],
      teachers: newEmp.role === 'teacher' ? [...prev.teachers, newEmp] : prev.teachers
    }), {
      action: 'CREATE',
      module: 'Xodimlar',
      objectId: newEmp.id,
      fields: 'fullName, position',
      oldVal: '-',
      newVal: newEmp.fullName
    });
    showToast('Yangi xodim muvaffaqiyatli qo‘shildi!');
    setIsModalOpen(false);
  };
  const calculateDynamicSalary = emp => {
    if (emp.salaryType === 'Belgilangan oylik' || emp.salaryType === 'Bonusli') return emp.salaryAmount;
    if (emp.salaryType === 'Soatbay') {
      const taughtCount = db.schedules.filter(s => s.teacherId === emp.id && s.status === 'O‘tildi').length;
      return Math.max(12, taughtCount * 4) * emp.salaryAmount;
    }
    if (emp.salaryType === 'Foizli') {
      const grpIds = new Set(db.groups.filter(g => g.teacherId === emp.id).map(g => g.id));
      const collected = db.payments.filter(p => grpIds.has(p.groupId) && p.status === 'Tasdiqlangan' && !p.isDemo && p.period === '11.2026').reduce((s, p) => s + p.amount, 0);
      return Math.round(collected * emp.salaryAmount / 100);
    }
    return emp.salaryAmount;
  };
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", null, React.createElement("h2", {
    className: "text-base font-bold text-slate-900 dark:text-white"
  }, "Xodimlar va O\u2018qituvchilar (", db.employees.length, " nafar)"), React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "4 xil maosh turi (Belgilangan oylik, Soatbay, Foizli, Bonusli) va o\u2018qituvchi profili")), currentUser.role === 'director' && React.createElement("button", {
    type: "button",
    onClick: () => setIsModalOpen(true),
    className: "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
  }, React.createElement(Plus, {
    className: "w-4 h-4"
  }), " Xodim qo\u2018shish")), React.createElement("div", {
    className: "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
  }, db.employees.map(emp => {
    const empGroups = db.groups.filter(g => g.teacherId === emp.id);
    const empStudentsCount = empGroups.reduce((s, g) => s + g.studentIds.length, 0);
    const calcSal = calculateDynamicSalary(emp);
    return React.createElement("div", {
      key: emp.id,
      className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3 hover:border-indigo-400 transition-all"
    }, React.createElement("div", {
      className: "flex items-start justify-between"
    }, React.createElement("div", null, React.createElement("h3", {
      className: "text-base font-bold text-slate-900 dark:text-white"
    }, emp.fullName), React.createElement("div", {
      className: "text-xs text-indigo-600 dark:text-indigo-400 font-semibold"
    }, emp.position)), React.createElement(Badge, {
      variant: getStatusVariant(emp.status)
    }, emp.status)), React.createElement("div", {
      className: "text-xs space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-700"
    }, React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Telefon:"), " ", React.createElement("strong", null, emp.phone)), React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Mutaxassislik:"), " ", React.createElement("strong", null, emp.specialization)), React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Ish jadvali:"), " ", React.createElement("strong", null, emp.workSchedule)), React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Maosh turi:"), " ", React.createElement("strong", null, emp.salaryType, " (", emp.salaryType === 'Foizli' ? `${emp.salaryAmount}%` : formatUZS(emp.salaryAmount), ")")), React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Hisoblangan maosh:"), " ", React.createElement("strong", {
      className: "text-emerald-600"
    }, formatUZS(calcSal))), emp.role === 'teacher' && React.createElement("div", {
      className: "flex justify-between"
    }, React.createElement("span", {
      className: "text-slate-400"
    }, "Guruhlar / O\u2018quvchilar:"), " ", React.createElement("strong", null, empGroups.length, " ta / ", empStudentsCount, " nafar"))), React.createElement("div", {
      className: "pt-2 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between"
    }, React.createElement("button", {
      type: "button",
      onClick: () => setSelectedEmp(emp),
      className: "text-xs font-semibold text-indigo-600 hover:underline"
    }, "To\u2018liq profil va ko\u2018rsatkichlar \u2192"), React.createElement(Badge, {
      variant: "primary"
    }, "KPI: ", emp.kpiScore, "%")));
  })), React.createElement(Modal, {
    isOpen: !!selectedEmp,
    onClose: () => setSelectedEmp(null),
    title: `Xodim Profili: ${selectedEmp?.fullName}`,
    maxWidth: "max-w-3xl"
  }, selectedEmp && (() => {
    const empGroups = db.groups.filter(g => g.teacherId === selectedEmp.id);
    const empGroupIds = new Set(empGroups.map(g => g.id));
    const empSchedules = db.schedules.filter(s => s.teacherId === selectedEmp.id);
    const empAtt = calculateAttendancePercentage(db.attendance.filter(a => empGroupIds.has(a.groupId)));
    const empHw = db.homework.filter(h => h.teacherId === selectedEmp.id);
    const empSalaries = db.salaries.filter(s => s.employeeId === selectedEmp.id);
    return React.createElement("div", {
      className: "space-y-4 text-xs"
    }, React.createElement("div", {
      className: "grid grid-cols-2 sm:grid-cols-4 gap-3"
    }, React.createElement("div", {
      className: "p-3 rounded-xl bg-slate-50 dark:bg-slate-900"
    }, "Guruhlar: ", React.createElement("strong", null, empGroups.length, " ta")), React.createElement("div", {
      className: "p-3 rounded-xl bg-slate-50 dark:bg-slate-900"
    }, "O\u2018tilgan darslar: ", React.createElement("strong", null, empSchedules.filter(s => s.status === 'O‘tildi').length, " ta")), React.createElement("div", {
      className: "p-3 rounded-xl bg-slate-50 dark:bg-slate-900"
    }, "Guruhlar davomati: ", React.createElement("strong", null, empAtt.percent, "%")), React.createElement("div", {
      className: "p-3 rounded-xl bg-slate-50 dark:bg-slate-900"
    }, "Uyga vazifalar: ", React.createElement("strong", null, empHw.length, " ta"))), React.createElement("div", null, React.createElement("h4", {
      className: "font-bold mb-2"
    }, "Biriktirilgan guruhlar va dars jadvali:"), React.createElement("div", {
      className: "space-y-1.5"
    }, empGroups.map(g => React.createElement("div", {
      key: g.id,
      className: "p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 flex justify-between"
    }, React.createElement("span", null, React.createElement("strong", null, g.name), " (", g.days, " \u2022 ", g.startTime, "\u2013", g.endTime, ")"), React.createElement("span", null, g.studentIds.length, " nafar o\u2018quvchi"))))), React.createElement("div", null, React.createElement("h4", {
      className: "font-bold mb-2"
    }, "Maosh tarixi:"), React.createElement("div", {
      className: "space-y-1.5"
    }, empSalaries.map(sal => React.createElement("div", {
      key: sal.id,
      className: "p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 flex justify-between"
    }, React.createElement("span", null, "Davr: ", sal.period, " (", sal.notes, ")"), React.createElement("strong", {
      className: "text-emerald-600"
    }, formatUZS(sal.totalAmount), " (", sal.status, ")"))))));
  })()), React.createElement(Modal, {
    isOpen: isModalOpen,
    onClose: () => setIsModalOpen(false),
    title: "Yangi xodim yoki o\u2018qituvchi qo\u2018shish"
  }, React.createElement("form", {
    onSubmit: handleAddEmployee,
    className: "space-y-4 text-xs"
  }, React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 gap-3.5"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Ism va familiya *"), React.createElement("input", {
    type: "text",
    required: true,
    value: form.fullName,
    onChange: e => setForm({
      ...form,
      fullName: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Telefon *"), React.createElement("input", {
    type: "text",
    required: true,
    value: form.phone,
    onChange: e => setForm({
      ...form,
      phone: formatPhoneInput(e.target.value)
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Lavozim"), React.createElement("input", {
    type: "text",
    value: form.position,
    onChange: e => setForm({
      ...form,
      position: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Tizimdagi roli"), React.createElement("select", {
    value: form.role,
    onChange: e => setForm({
      ...form,
      role: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "teacher"
  }, "O\u2018qituvchi"), React.createElement("option", {
    value: "admin"
  }, "Administrator"))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Maosh turi"), React.createElement("select", {
    value: form.salaryType,
    onChange: e => setForm({
      ...form,
      salaryType: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "Belgilangan oylik"
  }, "Belgilangan oylik"), React.createElement("option", {
    value: "Soatbay"
  }, "Soatbay"), React.createElement("option", {
    value: "Foizli"
  }, "Foizli (%)"), React.createElement("option", {
    value: "Bonusli"
  }, "Bonusli"))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Maosh miqdori (so\u2018m yoki %)"), React.createElement("input", {
    type: "number",
    min: 0,
    value: form.salaryAmount,
    onChange: e => setForm({
      ...form,
      salaryAmount: Math.max(0, parseInt(e.target.value || '0', 10))
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }))), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsModalOpen(false),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "submit",
    className: "px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold"
  }, "Saqlash")))));
};
const KPIView = ({
  db,
  currentUser,
  onUpdateDB,
  showToast
}) => {
  const visibleKpis = useMemo(() => {
    if (currentUser.role === 'teacher') {
      return db.kpiRecords.filter(k => k.employeeId === (currentUser.linkedEntityId || 'emp_t1'));
    }
    return db.kpiRecords;
  }, [db.kpiRecords, currentUser]);
  const handleApproveBonus = kpi => {
    if (currentUser.role !== 'director') {
      showToast('Faqat Direktor KPI bonusini moliyaviy tranzaksiya sifatida tasdiqlay oladi!', 'error');
      return;
    }
    if (kpi.isBonusApproved) return;
    const emp = db.employees.find(e => e.id === kpi.employeeId);
    const now = getNowTimestamp();
    const newExp = {
      id: generateId('exp'),
      title: `KPI Bonus to‘lovi: ${emp?.fullName} (${kpi.metricName})`,
      category: 'Xodimlar maoshi',
      amount: kpi.suggestedBonus,
      date: getTodayDDMMYYYY(),
      period: kpi.period,
      approvedBy: currentUser.fullName,
      notes: 'Direktor tomonidan tasdiqlangan KPI bonus',
      status: 'Tasdiqlangan',
      createdAt: getTodayDDMMYYYY(),
      updatedAt: now,
      createdBy: currentUser.username
    };
    onUpdateDB(prev => ({
      ...prev,
      kpiRecords: prev.kpiRecords.map(k => k.id === kpi.id ? {
        ...k,
        isBonusApproved: true,
        approvedBonus: k.suggestedBonus,
        status: 'Tasdiqlangan',
        updatedAt: now
      } : k),
      expenses: [newExp, ...prev.expenses]
    }), {
      action: 'PAYMENT',
      module: 'KPI Bonus',
      objectId: kpi.id,
      fields: 'isBonusApproved',
      oldVal: 'Kutilmoqda',
      newVal: `Tasdiqlandi: ${formatUZS(kpi.suggestedBonus)}`
    });
    showToast(`${emp?.fullName} uchun ${formatUZS(kpi.suggestedBonus)} KPI bonusi tasdiqlandi va Moliya xarajatlariga kiritildi!`);
  };
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", null, React.createElement("h2", {
    className: "text-base font-bold text-slate-900 dark:text-white"
  }, "Xodimlar KPI va Samaradorlik Tizimi"), React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "Formula: Bajarilish foizi = Haqiqiy natija / Maqsad \xD7 100 \u2022 Bonus faqat Direktor tasdiqlagach moliyaviy tranzaksiyaga aylanadi")), React.createElement(Badge, {
    variant: "info"
  }, "Eslatma: KPI xodimlarni baholashda yagona mezon emas")), React.createElement("div", {
    className: "grid grid-cols-1 md:grid-cols-2 gap-4"
  }, visibleKpis.map(kpi => {
    const emp = db.employees.find(e => e.id === kpi.employeeId);
    const completionPct = kpi.targetValue > 0 ? Math.round(kpi.actualValue / kpi.targetValue * 1000) / 10 : null;
    return React.createElement("div", {
      key: kpi.id,
      className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3"
    }, React.createElement("div", {
      className: "flex items-start justify-between"
    }, React.createElement("div", null, React.createElement("span", {
      className: "text-xs font-bold text-indigo-600"
    }, emp?.fullName, " (", emp?.position, ")"), React.createElement("h3", {
      className: "text-sm font-bold text-slate-900 dark:text-white mt-0.5"
    }, kpi.metricName)), React.createElement(Badge, {
      variant: kpi.isBonusApproved ? 'success' : 'warning'
    }, kpi.isBonusApproved ? 'Bonus tasdiqlangan' : 'Tasdiq kutilmoqda')), React.createElement("div", {
      className: "grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 text-xs"
    }, React.createElement("div", null, React.createElement("div", {
      className: "text-slate-400"
    }, "Maqsad"), React.createElement("div", {
      className: "font-bold text-sm"
    }, kpi.targetValue)), React.createElement("div", null, React.createElement("div", {
      className: "text-slate-400"
    }, "Haqiqiy natija"), React.createElement("div", {
      className: "font-bold text-sm text-indigo-600"
    }, kpi.actualValue)), React.createElement("div", null, React.createElement("div", {
      className: "text-slate-400"
    }, "Bajarilish %"), React.createElement("div", {
      className: "font-extrabold text-sm text-emerald-600"
    }, completionPct !== null ? `${completionPct}%` : 'N/A'))), React.createElement("div", {
      className: "text-xs flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-700"
    }, React.createElement("div", null, React.createElement("span", {
      className: "text-slate-400"
    }, "Taklif etilgan bonus:"), ' ', React.createElement("strong", {
      className: "text-emerald-600"
    }, formatUZS(kpi.suggestedBonus)), React.createElement("div", {
      className: "text-[11px] text-slate-500 mt-0.5"
    }, "Direktor izohi: ", kpi.directorComment)), currentUser.role === 'director' && !kpi.isBonusApproved && React.createElement("button", {
      type: "button",
      onClick: () => handleApproveBonus(kpi),
      className: "px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
    }, "Bonusni tasdiqlash")));
  })));
};
const TasksView = ({
  db,
  currentUser,
  onUpdateDB,
  showToast
}) => {
  const [viewMode, setViewMode] = useState('kanban');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    assigneeId: 'emp_adm1',
    deadline: '02.12.2026',
    priority: 'Yuqori'
  });
  const stages = ['Yangi', 'Bajarilmoqda', 'Tekshirilmoqda', 'Bajarildi'];
  const visibleTasks = useMemo(() => {
    if (currentUser.role === 'teacher') {
      return db.tasks.filter(t => t.assigneeId === (currentUser.linkedEntityId || 'emp_t1'));
    }
    return db.tasks;
  }, [db.tasks, currentUser]);
  const isTaskOverdue = task => {
    if (task.stage === 'Bajarildi') return false;
    return parseDDMMYYYY(task.deadline) < parseDDMMYYYY(getTodayDDMMYYYY());
  };
  const handleStageChange = (taskId, newStage) => {
    onUpdateDB(prev => ({
      ...prev,
      tasks: prev.tasks.map(t => t.id === taskId ? {
        ...t,
        stage: newStage,
        status: newStage,
        updatedAt: getNowTimestamp()
      } : t)
    }));
    showToast(`Vazifa holati "${newStage}" ga o‘zgartirildi.`);
  };
  const handleCreateTask = e => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const now = getNowTimestamp();
    const newTask = {
      id: generateId('tsk'),
      ...form,
      creatorId: currentUser.linkedEntityId || 'emp_dir',
      startDate: getTodayDDMMYYYY(),
      stage: 'Yangi',
      status: 'Yangi',
      comments: [],
      createdAt: getTodayDDMMYYYY(),
      updatedAt: now,
      createdBy: currentUser.username
    };
    onUpdateDB(prev => ({
      ...prev,
      tasks: [newTask, ...prev.tasks]
    }), {
      action: 'CREATE',
      module: 'Vazifalar',
      objectId: newTask.id,
      fields: 'title, assigneeId',
      oldVal: '-',
      newVal: newTask.title
    });
    showToast('Yangi vazifa biriktirildi!');
    setIsModalOpen(false);
  };
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", null, React.createElement("h2", {
    className: "text-base font-bold text-slate-900 dark:text-white"
  }, "Xodimlar Vazifalari (Task Management)"), React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "Muddati o\u2018tgan vazifalar avtomatik qizil belgi bilan ajratiladi")), React.createElement("div", {
    className: "flex items-center gap-2"
  }, React.createElement("div", {
    className: "inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setViewMode('kanban'),
    className: `px-3 py-1 rounded-lg text-xs font-semibold ${viewMode === 'kanban' ? 'bg-white dark:bg-slate-800 text-indigo-600 shadow-sm' : 'text-slate-500'}`
  }, "Kanban"), React.createElement("button", {
    type: "button",
    onClick: () => setViewMode('table'),
    className: `px-3 py-1 rounded-lg text-xs font-semibold ${viewMode === 'table' ? 'bg-white dark:bg-slate-800 text-indigo-600 shadow-sm' : 'text-slate-500'}`
  }, "Jadval")), (currentUser.role === 'director' || currentUser.role === 'admin') && React.createElement("button", {
    type: "button",
    onClick: () => setIsModalOpen(true),
    className: "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
  }, React.createElement(Plus, {
    className: "w-4 h-4"
  }), " Vazifa qo\u2018shish"))), viewMode === 'kanban' ? React.createElement("div", {
    className: "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4"
  }, stages.map(stg => {
    const stgTasks = visibleTasks.filter(t => t.stage === stg);
    return React.createElement("div", {
      key: stg,
      className: "bg-slate-100/80 dark:bg-slate-900/60 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3"
    }, React.createElement("div", {
      className: "flex items-center justify-between"
    }, React.createElement("span", {
      className: "text-xs font-bold text-slate-700 dark:text-slate-200"
    }, stg), React.createElement(Badge, {
      variant: getStatusVariant(stg)
    }, stgTasks.length)), React.createElement("div", {
      className: "space-y-2.5"
    }, stgTasks.map(tsk => {
      const emp = db.employees.find(e => e.id === tsk.assigneeId);
      const overdue = isTaskOverdue(tsk);
      return React.createElement("div", {
        key: tsk.id,
        className: `bg-white dark:bg-slate-800 p-3.5 rounded-xl border shadow-sm space-y-2 text-xs ${overdue ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'}`
      }, React.createElement("div", {
        className: "flex items-start justify-between gap-2"
      }, React.createElement("span", {
        className: "font-bold text-slate-900 dark:text-white"
      }, tsk.title), React.createElement(Badge, {
        variant: getStatusVariant(tsk.priority)
      }, tsk.priority)), React.createElement("p", {
        className: "text-slate-500 text-[11px]"
      }, tsk.description), React.createElement("div", {
        className: "flex items-center justify-between text-[11px] text-slate-400 pt-1"
      }, React.createElement("span", null, "Mas\u2019ul: ", React.createElement("strong", {
        className: "text-slate-700 dark:text-slate-200"
      }, emp?.fullName)), React.createElement("span", {
        className: overdue ? 'text-rose-600 font-bold' : ''
      }, overdue ? 'Muddati o‘tgan: ' : 'Muddat: ', tsk.deadline)), React.createElement("div", {
        className: "pt-2 border-t border-slate-100 dark:border-slate-700"
      }, React.createElement("select", {
        value: tsk.stage,
        onChange: e => handleStageChange(tsk.id, e.target.value),
        className: "w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
      }, stages.map(s => React.createElement("option", {
        key: s,
        value: s
      }, s)))));
    })));
  })) : React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
  }, React.createElement("div", {
    className: "overflow-x-auto"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
  }, React.createElement("tr", null, React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Vazifa"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Mas\u2019ul xodim"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Deadline"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Muhimlik"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Holati"))), React.createElement("tbody", {
    className: "divide-y divide-slate-200 dark:divide-slate-700"
  }, visibleTasks.map(t => {
    const emp = db.employees.find(e => e.id === t.assigneeId);
    const overdue = isTaskOverdue(t);
    return React.createElement("tr", {
      key: t.id
    }, React.createElement("td", {
      className: "px-4 py-3 font-bold text-slate-900 dark:text-white"
    }, t.title), React.createElement("td", {
      className: "px-4 py-3"
    }, emp?.fullName), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("span", {
      className: overdue ? 'text-rose-600 font-bold' : ''
    }, t.deadline), overdue && React.createElement(Badge, {
      variant: "danger",
      className: "ml-1.5"
    }, "Muddati o\u2018tgan")), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement(Badge, {
      variant: getStatusVariant(t.priority)
    }, t.priority)), React.createElement("td", {
      className: "px-4 py-3"
    }, React.createElement("select", {
      value: t.stage,
      onChange: e => handleStageChange(t.id, e.target.value),
      className: "px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
    }, stages.map(s => React.createElement("option", {
      key: s,
      value: s
    }, s)))));
  }))))), React.createElement(Modal, {
    isOpen: isModalOpen,
    onClose: () => setIsModalOpen(false),
    title: "Yangi vazifa yaratish",
    maxWidth: "max-w-md"
  }, React.createElement("form", {
    onSubmit: handleCreateTask,
    className: "space-y-4 text-xs"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Vazifa nomi *"), React.createElement("input", {
    type: "text",
    required: true,
    value: form.title,
    onChange: e => setForm({
      ...form,
      title: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Tavsifi"), React.createElement("textarea", {
    rows: 2,
    value: form.description,
    onChange: e => setForm({
      ...form,
      description: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", {
    className: "grid grid-cols-2 gap-3"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Mas\u2019ul xodim"), React.createElement("select", {
    value: form.assigneeId,
    onChange: e => setForm({
      ...form,
      assigneeId: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.employees.map(e => React.createElement("option", {
    key: e.id,
    value: e.id
  }, e.fullName)))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Muhimlik darajasi"), React.createElement("select", {
    value: form.priority,
    onChange: e => setForm({
      ...form,
      priority: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "Past"
  }, "Past"), React.createElement("option", {
    value: "O\u2018rtacha"
  }, "O\u2018rtacha"), React.createElement("option", {
    value: "Yuqori"
  }, "Yuqori"), React.createElement("option", {
    value: "Shoshilinch"
  }, "Shoshilinch")))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Deadline (DD.MM.YYYY)"), React.createElement("input", {
    type: "text",
    value: form.deadline,
    onChange: e => setForm({
      ...form,
      deadline: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", {
    className: "flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-700"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsModalOpen(false),
    className: "px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
  }, "Bekor qilish"), React.createElement("button", {
    type: "submit",
    className: "px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold"
  }, "Yaratish")))));
};
const NotificationsTelegramSmsView = ({
  db,
  currentUser,
  onUpdateDB,
  showToast,
  onNavigate
}) => {
  const [activeTab, setActiveTab] = useState('center');
  const [notifTypeFilter, setNotifTypeFilter] = useState('all');
  const [selectedStudentId, setSelectedStudentId] = useState(db.students[0]?.id || 'std_1');
  const [selectedGroupId, setSelectedGroupId] = useState('single');
  const [tgTemplateId, setTgTemplateId] = useState('tpl_1');
  const [smsTemplateId, setSmsTemplateId] = useState('tpl_6');
  const [logStatusFilter, setLogStatusFilter] = useState('all');
  const selectedStudent = db.students.find(s => s.id === selectedStudentId) || db.students[0];
  const studentCourse = db.courses.find(c => c.id === selectedStudent.courseId) || db.courses[0];
  const studentGroup = db.groups.find(g => g.id === selectedStudent.groupId) || db.groups[0];
  const studentFin = calculateStudentFinancials(selectedStudent.id, db.invoices, db.payments);
  const renderDynamicTemplate = (rawContent, std = selectedStudent) => {
    const crs = db.courses.find(c => c.id === std.courseId) || studentCourse;
    const grp = db.groups.find(g => g.id === std.groupId) || studentGroup;
    const fin = calculateStudentFinancials(std.id, db.invoices, db.payments);
    return rawContent.replace(/\{student_name\}/g, `${std.firstName} ${std.lastName}`).replace(/\{course_name\}/g, crs.name).replace(/\{group_name\}/g, grp.name).replace(/\{payment_amount\}/g, std.monthlyFee.toLocaleString('ru-RU')).replace(/\{debt_amount\}/g, fin.totalDebt.toLocaleString('ru-RU')).replace(/\{due_date\}/g, `05.12.2026`).replace(/\{lesson_time\}/g, grp.startTime).replace(/\{academy_name\}/g, db.settings.academyName);
  };
  const tgTemplates = db.messageTemplates.filter(t => t.channel === 'telegram');
  const smsTemplates = db.messageTemplates.filter(t => t.channel === 'sms');
  const activeTgTpl = tgTemplates.find(t => t.id === tgTemplateId) || tgTemplates[0];
  const activeSmsTpl = smsTemplates.find(t => t.id === smsTemplateId) || smsTemplates[0];
  const tgPreviewText = activeTgTpl ? renderDynamicTemplate(activeTgTpl.content) : '';
  const smsPreviewText = activeSmsTpl ? renderDynamicTemplate(activeSmsTpl.content) : '';
  const handleSendSimulation = (channel, mode) => {
    const now = getNowTimestamp();
    const tpl = channel === 'telegram' ? activeTgTpl : activeSmsTpl;
    if (!tpl) return;
    const recipients = channel === 'sms' && selectedGroupId !== 'single' ? db.students.filter(s => s.groupId === selectedGroupId) : [selectedStudent];
    const newLogs = recipients.map(st => ({
      id: generateId('mlog'),
      channel,
      recipientName: `${st.firstName} ${st.lastName}`,
      recipientContact: channel === 'telegram' ? st.telegram : st.phone,
      templateType: tpl.type,
      content: renderDynamicTemplate(tpl.content, st),
      sentAt: now,
      deliveryMode: mode,
      status: mode === 'Telegram ulashish' ? 'Qo‘lda ulashildi' : 'Demo yuborildi (Backend talab qilinadi)',
      createdAt: getTodayDDMMYYYY(),
      updatedAt: now,
      createdBy: currentUser.username
    }));
    onUpdateDB(prev => ({
      ...prev,
      messageLogs: [...newLogs, ...prev.messageLogs]
    }));
    if (mode === 'Telegram ulashish') {
      const shareUrl = `https://t.me/share/url?url=${encodeURIComponent('https://itacademy.uz')}&text=${encodeURIComponent(tgPreviewText)}`;
      window.open(shareUrl, '_blank', 'noopener,noreferrer');
    }
    showToast(`${newLogs.length} ta ${channel.toUpperCase()} xabari (${mode}) jurnalga yozildi!`);
  };
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", {
    className: "flex flex-wrap gap-2"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setActiveTab('center'),
    className: `px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${activeTab === 'center' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}`
  }, React.createElement(Bell, {
    className: "w-4 h-4"
  }), " Ichki Xabarnomalar (", db.notifications.filter(n => !n.isRead).length, ")"), currentUser.role !== 'student' && React.createElement(React.Fragment, null, React.createElement("button", {
    type: "button",
    onClick: () => setActiveTab('telegram'),
    className: `px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${activeTab === 'telegram' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}`
  }, React.createElement(Send, {
    className: "w-4 h-4"
  }), " Telegram Integratsiyasi (Demo)"), React.createElement("button", {
    type: "button",
    onClick: () => setActiveTab('sms'),
    className: `px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${activeTab === 'sms' ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}`
  }, React.createElement(Smartphone, {
    className: "w-4 h-4"
  }), " SMS Boshqaruv Paneli (Demo)")))), activeTab === 'center' && React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-4"
  }, React.createElement("div", {
    className: "flex flex-wrap items-center justify-between gap-2"
  }, React.createElement("select", {
    value: notifTypeFilter,
    onChange: e => setNotifTypeFilter(e.target.value),
    className: "px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  }, React.createElement("option", {
    value: "all"
  }, "Barcha turlar"), React.createElement("option", {
    value: "Qarzdorlik mavjud"
  }, "Qarzdorlik mavjud"), React.createElement("option", {
    value: "Bugun dars bor"
  }, "Bugun dars bor"), React.createElement("option", {
    value: "Yangi uyga vazifa"
  }, "Yangi uyga vazifa"), React.createElement("option", {
    value: "Yangi sertifikat"
  }, "Yangi sertifikat"), React.createElement("option", {
    value: "Yangi lid"
  }, "Yangi lid"), React.createElement("option", {
    value: "Tug\u2018ilgan kun"
  }, "Tug\u2018ilgan kun")), React.createElement("button", {
    type: "button",
    onClick: () => {
      onUpdateDB(prev => ({
        ...prev,
        notifications: prev.notifications.map(n => ({
          ...n,
          isRead: true
        }))
      }));
      showToast('Barcha bildirishnomalar o‘qilgan deb belgilandi.');
    },
    className: "px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300 text-xs font-semibold"
  }, "Barchasini o\u2018qilgan deb belgilash")), React.createElement("div", {
    className: "space-y-2.5"
  }, db.notifications.filter(n => notifTypeFilter === 'all' || n.type === notifTypeFilter).map(n => React.createElement("div", {
    key: n.id,
    className: `p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${n.isRead ? 'bg-slate-50/50 dark:bg-slate-900/30 border-slate-200 dark:border-slate-800' : 'bg-indigo-50/60 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-800'}`
  }, React.createElement("div", {
    className: "space-y-0.5"
  }, React.createElement("div", {
    className: "flex items-center gap-2"
  }, React.createElement(Badge, {
    variant: n.isRead ? 'neutral' : 'primary'
  }, n.type), React.createElement("span", {
    className: "font-bold text-slate-900 dark:text-white"
  }, n.title), React.createElement("span", {
    className: "text-[11px] text-slate-400"
  }, n.createdAt)), React.createElement("p", {
    className: "text-slate-600 dark:text-slate-300"
  }, n.message)), React.createElement("div", {
    className: "flex items-center gap-2"
  }, React.createElement("button", {
    type: "button",
    onClick: () => {
      onUpdateDB(prev => ({
        ...prev,
        notifications: prev.notifications.map(x => x.id === n.id ? {
          ...x,
          isRead: !x.isRead
        } : x)
      }));
    },
    className: "px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700"
  }, n.isRead ? 'O‘qilmagan qilish' : 'O‘qildi'), React.createElement("button", {
    type: "button",
    onClick: () => onNavigate(n.targetModule),
    className: "px-3 py-1 rounded-lg bg-indigo-600 text-white font-semibold"
  }, "Sahifaga o\u2018tish \u2192")))))), activeTab === 'telegram' && React.createElement("div", {
    className: "space-y-4"
  }, React.createElement("div", {
    className: "p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between"
  }, React.createElement("span", null, React.createElement("strong", null, "Integratsiya holati: DEMO REJIM (Backend talab qilinadi)."), " Xavfsizlik qoidasiga muvofiq Telegram Bot Token frontend yoki LocalStorage'da saqlanmaydi."), React.createElement(Badge, {
    variant: "warning"
  }, "TelegramAdapter v1")), React.createElement("div", {
    className: "grid grid-cols-1 lg:grid-cols-2 gap-6"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4 text-xs"
  }, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "Telegram Shablon va Xabar Simulyatsiyasi"), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "O\u2018quvchini tanlang"), React.createElement("select", {
    value: selectedStudentId,
    onChange: e => setSelectedStudentId(e.target.value),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.students.map(s => React.createElement("option", {
    key: s.id,
    value: s.id
  }, s.firstName, " ", s.lastName, " (", s.telegram, ")")))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Shablon turi (5 ta shablon)"), React.createElement("select", {
    value: tgTemplateId,
    onChange: e => setTgTemplateId(e.target.value),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, tgTemplates.map(t => React.createElement("option", {
    key: t.id,
    value: t.id
  }, t.type, " \u2014 ", t.title)))), React.createElement("div", {
    className: "p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5"
  }, React.createElement("div", {
    className: "text-[11px] font-bold text-indigo-600"
  }, "Jonli Preview (Dinamik o\u2018zgaruvchilar bilan):"), React.createElement("p", {
    className: "text-slate-800 dark:text-slate-200 leading-relaxed"
  }, tgPreviewText)), React.createElement("div", {
    className: "flex flex-wrap gap-2"
  }, React.createElement("button", {
    type: "button",
    onClick: () => handleSendSimulation('telegram', 'Demo rejim (Lokal)'),
    className: "px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold"
  }, "Test xabari simulyatsiyasi (Demo)"), React.createElement("button", {
    type: "button",
    onClick: () => handleSendSimulation('telegram', 'Telegram ulashish'),
    className: "px-4 py-2 rounded-xl bg-sky-600 text-white font-semibold flex items-center gap-1"
  }, React.createElement(ExternalLink, {
    className: "w-3.5 h-3.5"
  }), " Telegram orqali qo\u2018lda ulashish"))), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3 text-xs"
  }, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, "Qo\u2018llab-quvvatlanadigan Dinamik O\u2018zgaruvchilar"), React.createElement("div", {
    className: "grid grid-cols-2 gap-2 font-mono text-[11px]"
  }, React.createElement("div", {
    className: "p-2 rounded-lg bg-slate-50 dark:bg-slate-900"
  }, '{student_name}', " \u2192 ", selectedStudent.firstName), React.createElement("div", {
    className: "p-2 rounded-lg bg-slate-50 dark:bg-slate-900"
  }, '{course_name}', " \u2192 ", studentCourse.name), React.createElement("div", {
    className: "p-2 rounded-lg bg-slate-50 dark:bg-slate-900"
  }, '{group_name}', " \u2192 ", studentGroup.name), React.createElement("div", {
    className: "p-2 rounded-lg bg-slate-50 dark:bg-slate-900"
  }, '{payment_amount}', " \u2192 ", selectedStudent.monthlyFee), React.createElement("div", {
    className: "p-2 rounded-lg bg-slate-50 dark:bg-slate-900"
  }, '{debt_amount}', " \u2192 ", studentFin.totalDebt), React.createElement("div", {
    className: "p-2 rounded-lg bg-slate-50 dark:bg-slate-900"
  }, '{due_date}', " \u2192 05.12.2026"), React.createElement("div", {
    className: "p-2 rounded-lg bg-slate-50 dark:bg-slate-900"
  }, '{lesson_time}', " \u2192 ", studentGroup.startTime), React.createElement("div", {
    className: "p-2 rounded-lg bg-slate-50 dark:bg-slate-900"
  }, '{academy_name}', " \u2192 ", db.settings.academyName))))), activeTab === 'sms' && React.createElement("div", {
    className: "space-y-4"
  }, React.createElement("div", {
    className: "p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between"
  }, React.createElement("span", null, React.createElement("strong", null, "SMS shlyuz holati: DEMO REJIM (Backend talab qilinadi)."), " Eskiz/PlayMobile API parollari frontendda saqlanmaydi. Haqiqiy SMS yuborilmaydi."), React.createElement(Badge, {
    variant: "warning"
  }, "SmsGatewayAdapter v1")), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4 text-xs"
  }, React.createElement("div", {
    className: "grid grid-cols-1 md:grid-cols-3 gap-4"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Qabul qiluvchi (Yakka yoki Guruh)"), React.createElement("select", {
    value: selectedGroupId,
    onChange: e => setSelectedGroupId(e.target.value),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "single"
  }, "Yakka o\u2018quvchi"), db.groups.map(g => React.createElement("option", {
    key: g.id,
    value: g.id
  }, "Butun guruh: ", g.name, " (", g.studentIds.length, " nafar)")))), selectedGroupId === 'single' && React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "O\u2018quvchi va telefon tekshiruvi"), React.createElement("select", {
    value: selectedStudentId,
    onChange: e => setSelectedStudentId(e.target.value),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, db.students.map(s => React.createElement("option", {
    key: s.id,
    value: s.id
  }, s.firstName, " ", s.lastName, " (", s.phone, " ", isValidUzbekPhone(s.phone) ? '✓' : '!', ")")))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "SMS Shablon"), React.createElement("select", {
    value: smsTemplateId,
    onChange: e => setSmsTemplateId(e.target.value),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, smsTemplates.map(t => React.createElement("option", {
    key: t.id,
    value: t.id
  }, t.title))))), React.createElement("div", {
    className: "p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2"
  }, React.createElement("div", {
    className: "flex justify-between text-[11px] text-slate-500"
  }, React.createElement("span", null, "SMS Matni Preview:"), React.createElement("span", null, "Belgilar soni: ", React.createElement("strong", null, smsPreviewText.length, " ta"), " (", Math.ceil(smsPreviewText.length / 160), " SMS qism)")), React.createElement("p", {
    className: "font-medium text-slate-900 dark:text-white"
  }, smsPreviewText)), React.createElement("button", {
    type: "button",
    onClick: () => handleSendSimulation('sms', 'Demo rejim (Lokal)'),
    className: "px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
  }, "Demo SMS Yuborish (Lokal Jurnalga Yozish)"))), (activeTab === 'telegram' || activeTab === 'sms') && React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
  }, React.createElement("div", {
    className: "p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs"
  }, React.createElement("span", {
    className: "font-bold text-sm"
  }, "Xabarlar Tarixi (", db.messageLogs.length, " ta)"), React.createElement("select", {
    value: logStatusFilter,
    onChange: e => setLogStatusFilter(e.target.value),
    className: "px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "all"
  }, "Barcha kanallar"), React.createElement("option", {
    value: "telegram"
  }, "Faqat Telegram"), React.createElement("option", {
    value: "sms"
  }, "Faqat SMS"))), React.createElement("div", {
    className: "overflow-x-auto"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
  }, React.createElement("tr", null, React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Kanal"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Qabul qiluvchi"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Matn"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Vaqt"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Holat"))), React.createElement("tbody", {
    className: "divide-y divide-slate-200 dark:divide-slate-700"
  }, db.messageLogs.filter(m => logStatusFilter === 'all' || m.channel === logStatusFilter).map(m => React.createElement("tr", {
    key: m.id
  }, React.createElement("td", {
    className: "px-4 py-3 uppercase font-bold text-indigo-600"
  }, m.channel), React.createElement("td", {
    className: "px-4 py-3"
  }, React.createElement("div", {
    className: "font-bold"
  }, m.recipientName), React.createElement("div", {
    className: "text-slate-400"
  }, m.recipientContact)), React.createElement("td", {
    className: "px-4 py-3 max-w-md truncate"
  }, m.content), React.createElement("td", {
    className: "px-4 py-3"
  }, m.sentAt), React.createElement("td", {
    className: "px-4 py-3"
  }, React.createElement(Badge, {
    variant: "warning"
  }, m.status)))))))));
};
const ReportsView = ({
  db,
  onLogExport,
  showToast,
  onOpenPdf
}) => {
  const [category, setCategory] = useState('students');
  const [courseFilter, setCourseFilter] = useState('all');
  const [groupFilter, setGroupFilter] = useState('all');
  const categories = [{
    key: 'students',
    label: '1. O‘quvchilar hisoboti'
  }, {
    key: 'leads',
    label: '2. Lidlar hisoboti'
  }, {
    key: 'conversion',
    label: '3. Sotuv konversiyasi'
  }, {
    key: 'groups',
    label: '4. Guruhlar hisoboti'
  }, {
    key: 'attendance',
    label: '5. Davomat hisoboti'
  }, {
    key: 'finance',
    label: '6. Moliya hisoboti'
  }, {
    key: 'payments',
    label: '7. To‘lovlar hisoboti'
  }, {
    key: 'debtors',
    label: '8. Qarzdorlik hisoboti'
  }, {
    key: 'expenses',
    label: '9. Xarajatlar hisoboti'
  }, {
    key: 'salaries',
    label: '10. Maoshlar hisoboti'
  }, {
    key: 'teachers',
    label: '11. O‘qituvchilar hisoboti'
  }, {
    key: 'kpi',
    label: '12. KPI hisoboti'
  }, {
    key: 'exams',
    label: '13. Imtihon natijalari'
  }, {
    key: 'certificates',
    label: '14. Sertifikatlar hisoboti'
  }];
  const reportData = useMemo(() => {
    const activeCatLabel = categories.find(c => c.key === category)?.label || 'Hisobot';
    if (category === 'students') {
      const list = db.students.filter(s => (courseFilter === 'all' || s.courseId === courseFilter) && (groupFilter === 'all' || s.groupId === groupFilter));
      return {
        title: activeCatLabel,
        headers: ['ID', 'Ism va Familiya', 'Telefon', 'Kurs', 'Guruh', 'Oylik to‘lov (UZS)', 'Holati'],
        rows: list.map(s => [s.id, `${s.firstName} ${s.lastName}`, s.phone, db.courses.find(c => c.id === s.courseId)?.name || '', db.groups.find(g => g.id === s.groupId)?.name || '', s.monthlyFee, s.status]),
        summary: `Jami o‘quvchilar: ${list.length} nafar`
      };
    }
    if (category === 'leads' || category === 'conversion') {
      const list = db.leads.filter(l => courseFilter === 'all' || l.interestedCourseId === courseFilter);
      const converted = list.filter(l => l.stage === 'O‘quvchiga aylandi').length;
      const pct = list.length > 0 ? Math.round(converted / list.length * 100) : 0;
      return {
        title: activeCatLabel,
        headers: ['ID', 'Ism va Familiya', 'Telefon', 'Manba', 'Murojaat sanasi', 'Bosqich'],
        rows: list.map(l => [l.id, l.fullName, l.phone, l.source, l.inquiryDate, l.stage]),
        summary: `Jami lidlar: ${list.length} ta • Konversiya: ${converted} ta (${pct}%)`
      };
    }
    if (category === 'groups') {
      const list = db.groups.filter(g => courseFilter === 'all' || g.courseId === courseFilter);
      return {
        title: activeCatLabel,
        headers: ['Guruh ID', 'Nomi', 'O‘qituvchi', 'O‘quvchilar soni', 'Maks sig‘im', 'Holati'],
        rows: list.map(g => [g.id, g.name, db.employees.find(e => e.id === g.teacherId)?.fullName || '', g.studentIds.length, g.maxCapacity, g.status]),
        summary: `Jami guruhlar: ${list.length} ta`
      };
    }
    if (category === 'attendance') {
      const list = db.attendance.filter(a => groupFilter === 'all' || a.groupId === groupFilter);
      const stats = calculateAttendancePercentage(list);
      return {
        title: activeCatLabel,
        headers: ['Sana', 'O‘quvchi', 'Guruh', 'Holati', 'Izoh'],
        rows: list.slice(0, 60).map(a => {
          const st = db.students.find(s => s.id === a.studentId);
          const grp = db.groups.find(g => g.id === a.groupId);
          return [a.date, st ? `${st.firstName} ${st.lastName}` : a.studentId, grp?.name || '', a.status, a.comment];
        }),
        summary: `O‘rtacha davomat: ${stats.percent}% (${stats.presentCount}/${stats.markedCount})`
      };
    }
    if (category === 'payments' || category === 'finance') {
      const list = db.payments.filter(p => (courseFilter === 'all' || p.courseId === courseFilter) && (groupFilter === 'all' || p.groupId === groupFilter));
      const sum = list.filter(p => p.status === 'Tasdiqlangan' && !p.isDemo).reduce((s, p) => s + p.amount, 0);
      return {
        title: activeCatLabel,
        headers: ['Kvitansiya', 'O‘quvchi', 'Summa (UZS)', 'Sana', 'Davr', 'Usul', 'Holati'],
        rows: list.map(p => {
          const st = db.students.find(s => s.id === p.studentId);
          return [p.receiptNumber, st ? `${st.firstName} ${st.lastName}` : p.studentId, p.amount, p.date, p.period, p.method, p.status];
        }),
        summary: `Tasdiqlangan real tushum: ${formatUZS(sum)}`
      };
    }
    if (category === 'debtors') {
      const balances = db.invoices.map(i => calculateInvoiceBalance(i, db.payments)).filter(b => b.debt > 0);
      const sum = balances.reduce((s, b) => s + b.debt, 0);
      return {
        title: activeCatLabel,
        headers: ['Hisob ID', 'O‘quvchi', 'Telefon', 'Davr', 'Yakuniy hisob', 'To‘langan', 'Qarzdorlik (UZS)'],
        rows: balances.map(b => {
          const st = db.students.find(s => s.id === b.invoice.studentId);
          return [b.invoice.id, st ? `${st.firstName} ${st.lastName}` : '', st?.phone || '', b.invoice.period, b.invoice.finalAmount, b.confirmedPaid, b.debt];
        }),
        summary: `Umumiy qarzdorlik: ${formatUZS(sum)} (${balances.length} ta hisob)`
      };
    }
    if (category === 'expenses') {
      const sum = db.expenses.reduce((s, e) => s + e.amount, 0);
      return {
        title: activeCatLabel,
        headers: ['ID', 'Xarajat nomi', 'Kategoriya', 'Summa (UZS)', 'Sana', 'Tasdiqladi'],
        rows: db.expenses.map(e => [e.id, e.title, e.category, e.amount, e.date, e.approvedBy]),
        summary: `Jami xarajatlar: ${formatUZS(sum)}`
      };
    }
    if (category === 'salaries') {
      const sum = db.salaries.reduce((s, x) => s + x.totalAmount, 0);
      return {
        title: activeCatLabel,
        headers: ['Xodim', 'Davr', 'Asosiy hisob (UZS)', 'Bonus (UZS)', 'Jami (UZS)', 'Holati'],
        rows: db.salaries.map(sal => [db.employees.find(e => e.id === sal.employeeId)?.fullName || sal.employeeId, sal.period, sal.baseCalculated, sal.bonusAmount, sal.totalAmount, sal.status]),
        summary: `Jami maosh fondi: ${formatUZS(sum)}`
      };
    }
    if (category === 'teachers') {
      const tchs = db.employees.filter(e => e.role === 'teacher');
      return {
        title: activeCatLabel,
        headers: ['O‘qituvchi', 'Mutaxassislik', 'Telefon', 'Maosh turi', 'KPI (%)', 'Holati'],
        rows: tchs.map(t => [t.fullName, t.specialization, t.phone, t.salaryType, t.kpiScore, t.status]),
        summary: `Jami o‘qituvchilar: ${tchs.length} nafar`
      };
    }
    if (category === 'kpi') {
      return {
        title: activeCatLabel,
        headers: ['Xodim', 'Ko‘rsatkich', 'Maqsad', 'Haqiqiy natija', 'Bonus (UZS)', 'Holati'],
        rows: db.kpiRecords.map(k => [db.employees.find(e => e.id === k.employeeId)?.fullName || k.employeeId, k.metricName, k.targetValue, k.actualValue, k.suggestedBonus, k.isBonusApproved ? 'Tasdiqlangan' : 'Kutilmoqda']),
        summary: `KPI yozuvlari: ${db.kpiRecords.length} ta`
      };
    }
    if (category === 'exams') {
      return {
        title: activeCatLabel,
        headers: ['Imtihon', 'O‘quvchi', 'Ball', 'Foiz (%)', 'Holati'],
        rows: db.examResults.map(er => [db.exams.find(e => e.id === er.examId)?.name || er.examId, db.students.find(s => s.id === er.studentId)?.firstName || er.studentId, er.score, er.percentage, er.passed ? 'O‘tdi' : 'O‘tmadi']),
        summary: `Jami imtihon natijalari: ${db.examResults.length} ta`
      };
    }
    return {
      title: activeCatLabel,
      headers: ['Sertifikat №', 'O‘quvchi', 'Kurs', 'Shablon', 'Natija (%)', 'Berilgan sana', 'Holati'],
      rows: db.certificates.map(c => [c.certificateNumber, db.students.find(s => s.id === c.studentId)?.firstName || c.studentId, db.courses.find(cr => cr.id === c.courseId)?.name || c.courseId, c.template, c.finalScore, c.issueDate, c.status]),
      summary: `Jami sertifikatlar: ${db.certificates.length} ta`
    };
  }, [db, category, courseFilter, groupFilter]);
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", {
    className: "flex flex-wrap items-center gap-2"
  }, React.createElement("select", {
    value: category,
    onChange: e => setCategory(e.target.value),
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-bold"
  }, categories.map(c => React.createElement("option", {
    key: c.key,
    value: c.key
  }, c.label))), React.createElement("select", {
    value: courseFilter,
    onChange: e => setCourseFilter(e.target.value),
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  }, React.createElement("option", {
    value: "all"
  }, "Barcha kurslar"), db.courses.map(c => React.createElement("option", {
    key: c.id,
    value: c.id
  }, c.name))), React.createElement("select", {
    value: groupFilter,
    onChange: e => setGroupFilter(e.target.value),
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  }, React.createElement("option", {
    value: "all"
  }, "Barcha guruhlar"), db.groups.map(g => React.createElement("option", {
    key: g.id,
    value: g.id
  }, g.name)))), React.createElement("div", {
    className: "flex flex-wrap items-center gap-2"
  }, React.createElement("button", {
    type: "button",
    onClick: () => {
      exportToExcelXML(`hisobot_${category}_2026.xls`, category, reportData.headers, reportData.rows);
      onLogExport(reportData.title, 'Excel (.xls)');
      showToast('Hisobot Excel (.xls) formatida yuklab olindi!');
    },
    className: "px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
  }, React.createElement(FileSpreadsheet, {
    className: "w-4 h-4"
  }), " Excel (.XLS) Eksport"), React.createElement("button", {
    type: "button",
    onClick: () => {
      onOpenPdf({
        title: reportData.title,
        subtitle: `${db.settings.academyName} • Rasmiy analitik hisobot (${getTodayDDMMYYYY()})`,
        type: 'report',
        meta: [{
          label: 'O‘quv markazi',
          value: db.settings.academyName
        }, {
          label: 'Hisobot turi',
          value: reportData.title
        }, {
          label: 'Sana',
          value: getTodayDDMMYYYY()
        }, {
          label: 'Yakuniy ko‘rsatkich',
          value: reportData.summary
        }],
        headers: reportData.headers,
        rows: reportData.rows.slice(0, 35)
      });
      onLogExport(reportData.title, 'PDF');
    },
    className: "px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
  }, React.createElement(Printer, {
    className: "w-4 h-4"
  }), " PDF Eksport / Chop etish"), React.createElement("button", {
    type: "button",
    onClick: () => {
      exportToCSV(`hisobot_${category}_2026.csv`, reportData.headers, reportData.rows);
      onLogExport(reportData.title, 'CSV');
      showToast('Hisobot CSV formatida yuklab olindi!');
    },
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
  }, "CSV Eksport"))), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
  }, React.createElement("div", {
    className: "p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/40"
  }, React.createElement("h3", {
    className: "text-sm font-bold text-slate-900 dark:text-white"
  }, reportData.title), React.createElement(Badge, {
    variant: "primary"
  }, reportData.summary)), React.createElement("div", {
    className: "overflow-x-auto"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
  }, React.createElement("tr", null, reportData.headers.map((h, i) => React.createElement("th", {
    key: i,
    className: "px-4 py-3 font-semibold"
  }, h)))), React.createElement("tbody", {
    className: "divide-y divide-slate-200 dark:divide-slate-700"
  }, reportData.rows.slice(0, 30).map((row, rIdx) => React.createElement("tr", {
    key: rIdx,
    className: "hover:bg-slate-50/70 dark:hover:bg-slate-700/30"
  }, row.map((cell, cIdx) => React.createElement("td", {
    key: cIdx,
    className: "px-4 py-2.5"
  }, typeof cell === 'number' && cell > 10000 ? formatUZS(cell) : cell)))))))));
};
const AuditLogView = ({
  db
}) => {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const filteredLogs = useMemo(() => {
    return db.auditLogs.filter(a => {
      if (actionFilter !== 'all' && a.action !== actionFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return a.userName.toLowerCase().includes(q) || a.module.toLowerCase().includes(q) || a.newValue.toLowerCase().includes(q) || a.objectId.toLowerCase().includes(q);
      }
      return true;
    });
  }, [db.auditLogs, actionFilter, search]);
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2"
  }, React.createElement(Shield, {
    className: "w-4 h-4 shrink-0"
  }), React.createElement("span", null, React.createElement("strong", null, "Xavfsizlik izohi:"), " Ushbu Audit Log LocalStorage muhitida saqlanadi va faqat Direktor uchun ko\u2018rinadi. Haqiqiy o\u2018zgartirib bo\u2018lmaydigan (immutable) xavfsizlik jurnali uchun server bazasi talab qilinadi. Parol va maxfiy ma\u2019lumotlar jurnalga yozilmaydi.")), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
  }, React.createElement("div", {
    className: "flex items-center gap-2"
  }, React.createElement("input", {
    type: "text",
    value: search,
    onChange: e => setSearch(e.target.value),
    placeholder: "Foydalanuvchi, modul yoki qiymat bo\u2018yicha qidirish...",
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs w-72"
  }), React.createElement("select", {
    value: actionFilter,
    onChange: e => setActionFilter(e.target.value),
    className: "px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
  }, React.createElement("option", {
    value: "all"
  }, "Barcha amallar"), ['CREATE', 'UPDATE', 'ARCHIVE', 'DELETE', 'LOGIN', 'LOGOUT', 'PAYMENT', 'REFUND', 'ATTENDANCE', 'EXPORT', 'SETTINGS_CHANGE', 'BACKUP', 'RESTORE'].map(act => React.createElement("option", {
    key: act,
    value: act
  }, act)))), React.createElement(Badge, {
    variant: "primary"
  }, "Jami yozuvlar: ", filteredLogs.length, " ta")), React.createElement("div", {
    className: "bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
  }, React.createElement("div", {
    className: "overflow-x-auto"
  }, React.createElement("table", {
    className: "w-full text-left text-xs"
  }, React.createElement("thead", {
    className: "bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-700"
  }, React.createElement("tr", null, React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Event ID / Vaqt"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Foydalanuvchi (Rol)"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Amal turi"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Modul & Obyekt ID"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Maydonlar"), React.createElement("th", {
    className: "px-4 py-3 font-semibold"
  }, "Oldingi \u2192 Yangi qiymat"))), React.createElement("tbody", {
    className: "divide-y divide-slate-200 dark:divide-slate-700"
  }, filteredLogs.slice().reverse().map(log => React.createElement("tr", {
    key: log.id,
    className: "hover:bg-slate-50/70 dark:hover:bg-slate-700/30"
  }, React.createElement("td", {
    className: "px-4 py-3"
  }, React.createElement("div", {
    className: "font-mono text-[11px] text-slate-500"
  }, log.id), React.createElement("div", {
    className: "font-semibold"
  }, log.timestamp)), React.createElement("td", {
    className: "px-4 py-3"
  }, React.createElement("div", {
    className: "font-bold text-slate-900 dark:text-white"
  }, log.userName), React.createElement("div", {
    className: "text-slate-400 uppercase text-[10px]"
  }, log.userRole)), React.createElement("td", {
    className: "px-4 py-3"
  }, React.createElement(Badge, {
    variant: "info"
  }, log.action)), React.createElement("td", {
    className: "px-4 py-3"
  }, React.createElement("div", {
    className: "font-semibold"
  }, log.module), React.createElement("div", {
    className: "font-mono text-[11px] text-slate-400"
  }, log.objectId)), React.createElement("td", {
    className: "px-4 py-3"
  }, log.changedFields), React.createElement("td", {
    className: "px-4 py-3"
  }, React.createElement("span", {
    className: "text-slate-400 line-through mr-1.5"
  }, log.oldValue), React.createElement("span", {
    className: "font-semibold text-emerald-600 dark:text-emerald-400"
  }, "\u2192 ", log.newValue)))))))));
};
const SettingsView = ({
  db,
  onUpdateDB,
  onRestoreFullDB,
  showToast
}) => {
  const [tab, setTab] = useState('general');
  const [settingsForm, setSettingsForm] = useState(db.settings);
  const [clearStep, setClearStep] = useState(0);
  const [clearConfirmText, setClearConfirmText] = useState('');
  const storageStats = useMemo(() => getStorageUsageKB(db), [db]);
  const handleSaveSettings = e => {
    e.preventDefault();
    const wSum = Number(settingsForm.ratingWeights.exam) + Number(settingsForm.ratingWeights.homework) + Number(settingsForm.ratingWeights.attendance);
    if (wSum !== 100) {
      showToast(`Reyting og‘irliklari yig‘indisi aynan 100% bo‘lishi shart! (Hozir: ${wSum}%)`, 'error');
      return;
    }
    onUpdateDB(prev => ({
      ...prev,
      settings: settingsForm
    }), {
      action: 'SETTINGS_CHANGE',
      module: 'Sozlamalar',
      objectId: 'settings',
      fields: tab,
      oldVal: prevSettingsSummary(db.settings),
      newVal: prevSettingsSummary(settingsForm)
    });
    showToast('Tizim sozlamalari muvaffaqiyatli saqlandi!');
  };
  const prevSettingsSummary = s => `${s.academyName} (${s.theme}, ${s.ratingWeights.exam}/${s.ratingWeights.homework}/${s.ratingWeights.attendance})`;
  const handleDownloadJsonBackup = () => {
    const json = JSON.stringify(db, null, 2);
    const blob = new Blob([json], {
      type: 'application/json;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `it_academy_crm_v1_backup_${getTodayDDMMYYYY().replace(/\./g, '_')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onUpdateDB(prev => prev, {
      action: 'BACKUP',
      module: 'Ma’lumotlar',
      objectId: STORAGE_KEY,
      fields: 'JSON Backup',
      oldVal: '-',
      newVal: `${storageStats.kb} KB yuklab olindi`
    });
    showToast('JSON Backup fayli muvaffaqiyatli yuklab olindi!');
  };
  const handleImportJsonBackup = e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || ''));
        const validation = validateBackupSchema(parsed);
        if (!validation.valid) {
          showToast(`Yaroqsiz backup fayli bloklandi! Sabab: ${validation.reason}. Mavjud ma’lumotlar buzilmadi.`, 'error');
          return;
        }
        onRestoreFullDB(parsed, 'RESTORE');
        setSettingsForm(parsed.settings);
        showToast('JSON Backup muvaffaqiyatli tiklandi!');
      } catch {
        showToast('JSON faylni o‘qishda sintaktik xatolik! Mavjud ma’lumotlar saqlab qolindi.', 'error');
      }
    };
    reader.readAsText(file);
  };
  const handleResetToSeedDemo = () => {
    const fresh = createInitialSeedData();
    onRestoreFullDB(fresh, 'RESTORE');
    setSettingsForm(fresh.settings);
    showToast('Boshlang‘ich demo ma’lumotlar to‘liq qayta tiklandi!');
  };
  const handleExecuteTwoStepWipe = () => {
    if (clearConfirmText.trim() !== 'TOZALASH') {
      showToast('Tasdiqlash uchun katta harflar bilan "TOZALASH" deb yozing!', 'error');
      return;
    }
    const seed = createInitialSeedData();
    const emptyDb = {
      ...seed,
      students: [],
      leads: [],
      groups: [],
      enrollments: [],
      schedules: [],
      attendance: [],
      qrSessions: [],
      invoices: [],
      payments: [],
      expenses: [],
      salaries: [],
      homework: [],
      submissions: [],
      exams: [],
      examResults: [],
      certificates: [],
      tasks: [],
      messageLogs: []
    };
    onRestoreFullDB(emptyDb, 'SETTINGS_CHANGE');
    setClearStep(0);
    setClearConfirmText('');
    showToast('Barcha operatsion ma’lumotlar tozalandi (foydalanuvchilar va kurs katalogi saqlandi).', 'info');
  };
  return React.createElement("div", {
    className: "space-y-5"
  }, React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap gap-1.5"
  }, [['general', '1. Umumiy'], ['ui', '2. Interfeys'], ['finance', '3. Moliya'], ['education', '4. Ta’lim va Reyting'], ['staff', '5. Xodimlar va Rollar'], ['integrations', '6. Integratsiyalar'], ['data', '7. Ma’lumotlar va Backup']].map(([key, label]) => React.createElement("button", {
    key: key,
    type: "button",
    onClick: () => setTab(key),
    className: `px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${tab === key ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`
  }, label))), tab !== 'data' ? React.createElement("form", {
    onSubmit: handleSaveSettings,
    className: "bg-white dark:bg-slate-800 p-6 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-5 text-xs"
  }, tab === 'general' && React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 gap-4"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "O\u2018quv markazi nomi"), React.createElement("input", {
    type: "text",
    value: settingsForm.academyName,
    onChange: e => setSettingsForm({
      ...settingsForm,
      academyName: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Qisqa logotip matni"), React.createElement("input", {
    type: "text",
    value: settingsForm.logoText,
    onChange: e => setSettingsForm({
      ...settingsForm,
      logoText: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Markaz telefoni"), React.createElement("input", {
    type: "text",
    value: settingsForm.phone,
    onChange: e => setSettingsForm({
      ...settingsForm,
      phone: formatPhoneInput(e.target.value)
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Elektron pochta"), React.createElement("input", {
    type: "email",
    value: settingsForm.email,
    onChange: e => setSettingsForm({
      ...settingsForm,
      email: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Direktor F.I.Sh."), React.createElement("input", {
    type: "text",
    value: settingsForm.directorName,
    onChange: e => setSettingsForm({
      ...settingsForm,
      directorName: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Ish vaqti"), React.createElement("input", {
    type: "text",
    value: settingsForm.workingHours,
    onChange: e => setSettingsForm({
      ...settingsForm,
      workingHours: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", {
    className: "sm:col-span-2"
  }, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Manzil"), React.createElement("input", {
    type: "text",
    value: settingsForm.address,
    onChange: e => setSettingsForm({
      ...settingsForm,
      address: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }))), tab === 'ui' && React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 gap-4"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Mavzu rejimi (Light / Dark / System)"), React.createElement("select", {
    value: settingsForm.theme,
    onChange: e => setSettingsForm({
      ...settingsForm,
      theme: e.target.value
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }, React.createElement("option", {
    value: "light"
  }, "Light Mode (Yorug\u2018)"), React.createElement("option", {
    value: "dark"
  }, "Dark Mode (Tungi)"), React.createElement("option", {
    value: "system"
  }, "System Mode"))), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Tizim tili"), React.createElement("input", {
    type: "text",
    disabled: true,
    value: settingsForm.language,
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900"
  }))), tab === 'finance' && React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-3 gap-4"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Asosiy valyuta"), React.createElement("input", {
    type: "text",
    disabled: true,
    value: settingsForm.currency,
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Standart to\u2018lov kuni (oyning sanasi)"), React.createElement("input", {
    type: "number",
    min: 1,
    max: 28,
    value: settingsForm.defaultPaymentDay,
    onChange: e => setSettingsForm({
      ...settingsForm,
      defaultPaymentDay: parseInt(e.target.value || '5', 10)
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Maksimal chegirma foizi (%)"), React.createElement("input", {
    type: "number",
    min: 0,
    max: 100,
    value: settingsForm.maxDiscountPercent,
    onChange: e => setSettingsForm({
      ...settingsForm,
      maxDiscountPercent: parseInt(e.target.value || '50', 10)
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  }))), tab === 'education' && React.createElement("div", {
    className: "space-y-4"
  }, React.createElement("div", {
    className: "p-4 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-3"
  }, React.createElement("div", {
    className: "font-bold text-indigo-900 dark:text-indigo-200"
  }, "O\u2018quvchilar Reytingi Og\u2018irliklari (Yig\u2018indi 100% bo\u2018lishi shart!)"), React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-3 gap-4"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Imtihon natijalari (%)"), React.createElement("input", {
    type: "number",
    value: settingsForm.ratingWeights.exam,
    onChange: e => setSettingsForm({
      ...settingsForm,
      ratingWeights: {
        ...settingsForm.ratingWeights,
        exam: parseInt(e.target.value || '0', 10)
      }
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Uyga vazifalar (%)"), React.createElement("input", {
    type: "number",
    value: settingsForm.ratingWeights.homework,
    onChange: e => setSettingsForm({
      ...settingsForm,
      ratingWeights: {
        ...settingsForm.ratingWeights,
        homework: parseInt(e.target.value || '0', 10)
      }
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Davomat (%)"), React.createElement("input", {
    type: "number",
    value: settingsForm.ratingWeights.attendance,
    onChange: e => setSettingsForm({
      ...settingsForm,
      ratingWeights: {
        ...settingsForm.ratingWeights,
        attendance: parseInt(e.target.value || '0', 10)
      }
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
  })))), React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 gap-4"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Sertifikat uchun minimal davomat (%)"), React.createElement("input", {
    type: "number",
    value: settingsForm.minAttendanceForCert,
    onChange: e => setSettingsForm({
      ...settingsForm,
      minAttendanceForCert: parseInt(e.target.value || '75', 10)
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Sertifikat uchun minimal yakuniy ball (%)"), React.createElement("input", {
    type: "number",
    value: settingsForm.minScoreForCert,
    onChange: e => setSettingsForm({
      ...settingsForm,
      minScoreForCert: parseInt(e.target.value || '60', 10)
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })))), tab === 'staff' && React.createElement("div", {
    className: "space-y-2"
  }, React.createElement("div", {
    className: "font-bold"
  }, "Tizim Foydalanuvchilari va Rollar (4 ta rol):"), db.users.map(u => React.createElement("div", {
    key: u.id,
    className: "p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between"
  }, React.createElement("div", null, React.createElement("div", {
    className: "font-bold"
  }, u.fullName, " (", React.createElement("code", {
    className: "text-indigo-600"
  }, u.username), ")"), React.createElement("div", {
    className: "text-slate-500"
  }, u.phone, " \u2022 ", u.email)), React.createElement(Badge, {
    variant: "primary"
  }, u.role.toUpperCase())))), tab === 'integrations' && React.createElement("div", {
    className: "space-y-4"
  }, React.createElement("div", {
    className: "p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 text-amber-800 dark:text-amber-200"
  }, React.createElement("strong", null, "Xavfsizlik va Backend Arxitekturasi:"), " Telegram Bot Token, SMS provayder maxfiy kaliti hamda Click/Payme/Uzum Secret Key kalitlari hech qachon frontend yoki LocalStorage'da saqlanmaydi. Haqiqiy integratsiya uchun backend webhook endpoint talab etiladi."), React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 gap-4"
  }, React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "Telegram Kanal / Chat ID"), React.createElement("input", {
    type: "text",
    value: settingsForm.integrations.telegramChatId,
    onChange: e => setSettingsForm({
      ...settingsForm,
      integrations: {
        ...settingsForm.integrations,
        telegramChatId: e.target.value
      }
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })), React.createElement("div", null, React.createElement("label", {
    className: "block font-semibold mb-1"
  }, "SMS Yuboruvchi Nomi (Alpha-name)"), React.createElement("input", {
    type: "text",
    value: settingsForm.integrations.smsSenderName,
    onChange: e => setSettingsForm({
      ...settingsForm,
      integrations: {
        ...settingsForm.integrations,
        smsSenderName: e.target.value
      }
    }),
    className: "w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
  })))), React.createElement("div", {
    className: "pt-3 border-t border-slate-200 dark:border-slate-700 flex justify-end"
  }, React.createElement("button", {
    type: "submit",
    className: "px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-sm"
  }, "Sozlamalarni saqlash"))) : React.createElement("div", {
    className: "bg-white dark:bg-slate-800 p-6 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-6 text-xs"
  }, React.createElement("div", {
    className: "flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
  }, React.createElement("div", null, React.createElement("div", {
    className: "font-bold text-sm text-slate-900 dark:text-white"
  }, "LocalStorage Xotira Bandligi (`", STORAGE_KEY, "`)"), React.createElement("div", {
    className: "text-slate-500 mt-0.5"
  }, "Schema versiyasi: ", React.createElement("strong", null, "v", db.schemaVersion), " \u2022 Kelajakda Supabase / PostgreSQL migratsiyasiga 100% mos")), React.createElement("div", {
    className: "text-right"
  }, React.createElement("div", {
    className: "text-lg font-extrabold text-indigo-600"
  }, storageStats.kb, " KB / 5 120 KB"), React.createElement("div", {
    className: "text-slate-400"
  }, storageStats.percentOf5MB, "% band"))), React.createElement("div", {
    className: "grid grid-cols-1 md:grid-cols-3 gap-4"
  }, React.createElement("div", {
    className: "p-4 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3"
  }, React.createElement("div", {
    className: "font-bold text-sm"
  }, "1. JSON Backup Yuklab Olish"), React.createElement("p", {
    className: "text-slate-500"
  }, "Barcha 27 ta kolleksiya ma\u2019lumotlarini yagona JSON fayl sifatida kompyuterga saqlash."), React.createElement("button", {
    type: "button",
    onClick: handleDownloadJsonBackup,
    className: "w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center justify-center gap-2"
  }, React.createElement(Download, {
    className: "w-4 h-4"
  }), " JSON Backup Yuklab Olish")), React.createElement("div", {
    className: "p-4 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3"
  }, React.createElement("div", {
    className: "font-bold text-sm"
  }, "2. JSON Backup Import (Restore)"), React.createElement("p", {
    className: "text-slate-500"
  }, "Schema validatsiyasi orqali tekshirib tiklaydi. Noto\u2018g\u2018ri fayl mavjud ma\u2019lumotlarni buzmaydi."), React.createElement("label", {
    className: "w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-2 cursor-pointer"
  }, React.createElement(Upload, {
    className: "w-4 h-4"
  }), " JSON Fayl Tanlash va Tiklash", React.createElement("input", {
    type: "file",
    accept: ".json",
    onChange: handleImportJsonBackup,
    className: "hidden"
  }))), React.createElement("div", {
    className: "p-4 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3"
  }, React.createElement("div", {
    className: "font-bold text-sm"
  }, "3. Demo Ma\u2019lumotlarni Tiklash"), React.createElement("p", {
    className: "text-slate-500"
  }, "42 ta o\u2018quvchi, 26 ta lid, 8 ta kurs, 10 ta guruh va 64 ta to\u2018lovdan iborat boshlang\u2018ich holatga qaytarish."), React.createElement("button", {
    type: "button",
    onClick: handleResetToSeedDemo,
    className: "w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center justify-center gap-2"
  }, React.createElement(RefreshCw, {
    className: "w-4 h-4"
  }), " Demo Bazani Qayta Yuklash"))), React.createElement("div", {
    className: "p-5 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 space-y-3"
  }, React.createElement("div", {
    className: "font-bold text-sm text-rose-700 dark:text-rose-300"
  }, "Xavfli hudud: Barcha operatsion ma\u2019lumotlarni tozalash (2 bosqichli tasdiqlash)"), clearStep === 0 && React.createElement("button", {
    type: "button",
    onClick: () => setClearStep(1),
    className: "px-4 py-2 rounded-xl bg-rose-600 text-white font-bold"
  }, "1-bosqich: Barcha ma\u2019lumotlarni tozalashni boshlash"), clearStep === 1 && React.createElement("div", {
    className: "space-y-2"
  }, React.createElement("p", {
    className: "text-rose-700 dark:text-rose-200 font-semibold"
  }, "Haqiqatan ham barcha o\u2018quvchilar, lidlar, guruhlar va moliya yozuvlarini tozalamoqchimisiz?"), React.createElement("div", {
    className: "flex gap-2"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setClearStep(2),
    className: "px-4 py-2 rounded-xl bg-rose-700 text-white font-bold"
  }, "Ha, 2-bosqichga o\u2018tish"), React.createElement("button", {
    type: "button",
    onClick: () => setClearStep(0),
    className: "px-4 py-2 rounded-xl border border-slate-300"
  }, "Bekor qilish"))), clearStep === 2 && React.createElement("div", {
    className: "space-y-2"
  }, React.createElement("label", {
    className: "block font-bold text-rose-800 dark:text-rose-200"
  }, "Tasdiqlash uchun quyidagi maydonga katta harflar bilan ", React.createElement("code", {
    className: "bg-white px-1.5 py-0.5 rounded"
  }, "TOZALASH"), " so\u2018zini kiriting:"), React.createElement("div", {
    className: "flex flex-wrap gap-2"
  }, React.createElement("input", {
    type: "text",
    value: clearConfirmText,
    onChange: e => setClearConfirmText(e.target.value),
    placeholder: "TOZALASH",
    className: "px-3 py-2 rounded-xl border border-rose-300 bg-white dark:bg-slate-900 font-mono"
  }), React.createElement("button", {
    type: "button",
    onClick: handleExecuteTwoStepWipe,
    className: "px-4 py-2 rounded-xl bg-rose-600 text-white font-bold"
  }, "Yakuniy tasdiqlash va tozalash"), React.createElement("button", {
    type: "button",
    onClick: () => {
      setClearStep(0);
      setClearConfirmText('');
    },
    className: "px-4 py-2 rounded-xl border border-slate-300"
  }, "Bekor qilish"))))));
};
const GlobalSearchModal = ({
  isOpen,
  onClose,
  db,
  currentUser,
  onNavigate
}) => {
  const [query, setQuery] = useState('');
  if (!isOpen) return null;
  const q = query.trim().toLowerCase();
  const canSeeLeads = currentUser.role === 'director' || currentUser.role === 'admin';
  const canSeeFinance = currentUser.role === 'director' || currentUser.role === 'admin';
  const matchedStudents = q ? db.students.filter(s => `${s.firstName} ${s.lastName}`.toLowerCase().includes(q) || s.phone.toLowerCase().includes(q) || s.id.toLowerCase().includes(q)).slice(0, 4) : [];
  const matchedLeads = q && canSeeLeads ? db.leads.filter(l => l.fullName.toLowerCase().includes(q) || l.phone.toLowerCase().includes(q)).slice(0, 4) : [];
  const matchedTeachers = q ? db.employees.filter(e => e.fullName.toLowerCase().includes(q) || e.specialization.toLowerCase().includes(q)).slice(0, 3) : [];
  const matchedCourses = q ? db.courses.filter(c => c.name.toLowerCase().includes(q)).slice(0, 3) : [];
  const matchedGroups = q ? db.groups.filter(g => g.name.toLowerCase().includes(q)).slice(0, 3) : [];
  const matchedPayments = q && canSeeFinance ? db.payments.filter(p => p.receiptNumber.toLowerCase().includes(q)).slice(0, 3) : [];
  const matchedCerts = q ? db.certificates.filter(c => c.certificateNumber.toLowerCase().includes(q)).slice(0, 3) : [];
  return React.createElement(Modal, {
    isOpen: isOpen,
    onClose: onClose,
    title: "Global Qidiruv (Ctrl + K)",
    maxWidth: "max-w-2xl"
  }, React.createElement("div", {
    className: "space-y-4 text-xs"
  }, React.createElement("div", {
    className: "relative"
  }, React.createElement(Search, {
    className: "w-4 h-4 text-slate-400 absolute left-3.5 top-3"
  }), React.createElement("input", {
    type: "text",
    autoFocus: true,
    value: query,
    onChange: e => setQuery(e.target.value),
    placeholder: "O\u2018quvchi, lid, o\u2018qituvchi, kurs, guruh, kvitansiya yoki sertifikat raqamini yozing...",
    className: "w-full pl-10 pr-4 py-2.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
  })), !q ? React.createElement("div", {
    className: "p-6 text-center text-slate-400"
  }, "Qidirish uchun kamida 1 ta harf yoki raqam kiriting. Natijalar joriy rolingiz (", currentUser.role.toUpperCase(), ") ruxsatlari asosida filtrlanadi.") : React.createElement("div", {
    className: "space-y-3 max-h-80 overflow-y-auto"
  }, matchedStudents.length > 0 && React.createElement("div", null, React.createElement("div", {
    className: "font-bold text-slate-400 uppercase text-[10px] mb-1"
  }, "O\u2018quvchilar"), matchedStudents.map(s => React.createElement("button", {
    key: s.id,
    type: "button",
    onClick: () => {
      onNavigate('students');
      onClose();
    },
    className: "w-full text-left p-2.5 rounded-xl hover:bg-indigo-50 dark:hover:bg-slate-700 flex justify-between"
  }, React.createElement("span", {
    className: "font-bold"
  }, s.firstName, " ", s.lastName, " (", s.phone, ")"), React.createElement(Badge, {
    variant: "info"
  }, s.id)))), matchedLeads.length > 0 && React.createElement("div", null, React.createElement("div", {
    className: "font-bold text-slate-400 uppercase text-[10px] mb-1"
  }, "Lidlar"), matchedLeads.map(l => React.createElement("button", {
    key: l.id,
    type: "button",
    onClick: () => {
      onNavigate('leads');
      onClose();
    },
    className: "w-full text-left p-2.5 rounded-xl hover:bg-indigo-50 dark:hover:bg-slate-700 flex justify-between"
  }, React.createElement("span", {
    className: "font-bold"
  }, l.fullName, " (", l.phone, ")"), React.createElement(Badge, {
    variant: "warning"
  }, l.stage)))), matchedGroups.length > 0 && React.createElement("div", null, React.createElement("div", {
    className: "font-bold text-slate-400 uppercase text-[10px] mb-1"
  }, "Guruhlar"), matchedGroups.map(g => React.createElement("button", {
    key: g.id,
    type: "button",
    onClick: () => {
      onNavigate('groups');
      onClose();
    },
    className: "w-full text-left p-2.5 rounded-xl hover:bg-indigo-50 dark:hover:bg-slate-700 flex justify-between"
  }, React.createElement("span", {
    className: "font-bold"
  }, g.name), React.createElement("span", null, g.days, " \u2022 ", g.startTime)))), matchedCourses.length > 0 && React.createElement("div", null, React.createElement("div", {
    className: "font-bold text-slate-400 uppercase text-[10px] mb-1"
  }, "Kurslar"), matchedCourses.map(c => React.createElement("button", {
    key: c.id,
    type: "button",
    onClick: () => {
      onNavigate('courses');
      onClose();
    },
    className: "w-full text-left p-2.5 rounded-xl hover:bg-indigo-50 dark:hover:bg-slate-700 flex justify-between"
  }, React.createElement("span", {
    className: "font-bold"
  }, c.name), React.createElement("span", null, formatUZS(c.monthlyPrice))))), matchedTeachers.length > 0 && React.createElement("div", null, React.createElement("div", {
    className: "font-bold text-slate-400 uppercase text-[10px] mb-1"
  }, "O\u2018qituvchilar va Xodimlar"), matchedTeachers.map(t => React.createElement("button", {
    key: t.id,
    type: "button",
    onClick: () => {
      onNavigate('employees');
      onClose();
    },
    className: "w-full text-left p-2.5 rounded-xl hover:bg-indigo-50 dark:hover:bg-slate-700 flex justify-between"
  }, React.createElement("span", {
    className: "font-bold"
  }, t.fullName), React.createElement("span", null, t.position)))), matchedPayments.length > 0 && React.createElement("div", null, React.createElement("div", {
    className: "font-bold text-slate-400 uppercase text-[10px] mb-1"
  }, "Tranzaksiyalar"), matchedPayments.map(p => React.createElement("button", {
    key: p.id,
    type: "button",
    onClick: () => {
      onNavigate('finance');
      onClose();
    },
    className: "w-full text-left p-2.5 rounded-xl hover:bg-indigo-50 dark:hover:bg-slate-700 flex justify-between"
  }, React.createElement("span", {
    className: "font-bold"
  }, p.receiptNumber), React.createElement("span", {
    className: "text-emerald-600 font-bold"
  }, formatUZS(p.amount))))), matchedCerts.length > 0 && React.createElement("div", null, React.createElement("div", {
    className: "font-bold text-slate-400 uppercase text-[10px] mb-1"
  }, "Sertifikatlar"), matchedCerts.map(c => React.createElement("button", {
    key: c.id,
    type: "button",
    onClick: () => {
      onNavigate('certificates');
      onClose();
    },
    className: "w-full text-left p-2.5 rounded-xl hover:bg-indigo-50 dark:hover:bg-slate-700 flex justify-between"
  }, React.createElement("span", {
    className: "font-bold"
  }, c.certificateNumber), React.createElement("span", null, c.issueDate)))))));
};
const ROLE_ALLOWED_MODULES = {
  director: ['dashboard', 'leads', 'students', 'courses', 'groups', 'schedule', 'attendance', 'homework', 'exams', 'rating', 'certificates', 'finance', 'employees', 'kpi', 'tasks', 'reports', 'notifications', 'audit', 'settings'],
  admin: ['dashboard', 'leads', 'students', 'courses', 'groups', 'schedule', 'attendance', 'certificates', 'finance', 'tasks', 'reports', 'notifications'],
  teacher: ['dashboard', 'groups', 'schedule', 'attendance', 'homework', 'exams', 'rating', 'kpi', 'tasks', 'notifications'],
  student: ['dashboard', 'courses', 'groups', 'schedule', 'attendance', 'homework', 'exams', 'rating', 'certificates', 'finance', 'notifications']
};
function App() {
  const [{
    db,
    initError
  }, setDbState] = useState(() => {
    const loaded = loadDatabase();
    return {
      db: loaded.db,
      initError: loaded.error
    };
  });
  const [currentUser, setCurrentUser] = useState(() => {
    return db.users[0] || null;
  });
  const [activeModule, setActiveModule] = useState('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => db.settings.theme === 'dark');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [pdfDoc, setPdfDoc] = useState(null);
  const [toast, setToast] = useState(null);
  const showToast = (msg, type = 'success') => {
    setToast({
      msg,
      type
    });
  };
  useEffect(() => {
    if (initError) {
      showToast(initError, 'info');
    }
  }, [initError]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const onKeyDown = e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  const handleUpdateDB = (updater, auditMsg) => {
    setDbState(prev => {
      let next = updater(prev.db);
      if (auditMsg && currentUser) {
        const now = getNowTimestamp();
        const newLog = {
          id: generateId('aud'),
          userId: currentUser.id,
          userName: currentUser.fullName,
          userRole: currentUser.role,
          action: auditMsg.action,
          module: auditMsg.module,
          objectId: auditMsg.objectId,
          timestamp: now,
          changedFields: auditMsg.fields,
          oldValue: auditMsg.oldVal,
          newValue: auditMsg.newVal,
          status: 'Faol',
          createdAt: getTodayDDMMYYYY(),
          updatedAt: now,
          createdBy: currentUser.username
        };
        next = {
          ...next,
          auditLogs: [...next.auditLogs, newLog]
        };
      }
      const res = saveDatabase(next);
      if (!res.ok && res.error) {
        showToast(res.error, 'error');
      }
      return {
        ...prev,
        db: next
      };
    });
  };
  const handleRestoreFullDB = (newDb, actionType) => {
    setDbState(prev => {
      const now = getNowTimestamp();
      const log = {
        id: generateId('aud'),
        userId: currentUser?.id || 'usr_dir',
        userName: currentUser?.fullName || 'Direktor',
        userRole: currentUser?.role || 'director',
        action: actionType,
        module: 'Ma’lumotlar bazasi',
        objectId: STORAGE_KEY,
        timestamp: now,
        changedFields: 'To‘liq baza',
        oldValue: '-',
        newValue: actionType === 'RESTORE' ? 'JSON Backup tiklandi' : 'Baza yangilandi',
        status: 'Faol',
        createdAt: getTodayDDMMYYYY(),
        updatedAt: now,
        createdBy: currentUser?.username || 'director'
      };
      const withLog = {
        ...newDb,
        auditLogs: [...(newDb.auditLogs || []), log]
      };
      saveDatabase(withLog);
      return {
        ...prev,
        db: withLog
      };
    });
  };
  const toggleTheme = () => {
    const nextDark = !darkMode;
    setDarkMode(nextDark);
    handleUpdateDB(prev => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: nextDark ? 'dark' : 'light'
      }
    }));
  };
  const handleLogin = user => {
    setCurrentUser(user);
    setActiveModule('dashboard');
    handleUpdateDB(prev => prev, {
      action: 'LOGIN',
      module: 'Autentifikatsiya',
      objectId: user.id,
      fields: 'Sessiya',
      oldVal: '-',
      newVal: `${user.fullName} (${user.role}) tizimga kirdi`
    });
    showToast(`Xush kelibsiz, ${user.fullName} (${user.role.toUpperCase()})!`);
  };
  const handleLogout = () => {
    if (currentUser) {
      handleUpdateDB(prev => prev, {
        action: 'LOGOUT',
        module: 'Autentifikatsiya',
        objectId: currentUser.id,
        fields: 'Sessiya',
        oldVal: currentUser.username,
        newVal: 'Tizimdan chiqdi'
      });
    }
    setCurrentUser(null);
    setProfileMenuOpen(false);
  };
  if (!currentUser) {
    return React.createElement(ErrorBoundary, null, React.createElement("div", {
      className: darkMode ? 'dark' : ''
    }, React.createElement(LoginView, {
      users: db.users,
      academyName: db.settings.academyName,
      onLogin: handleLogin
    })));
  }
  const allowedModules = ROLE_ALLOWED_MODULES[currentUser.role] || ['dashboard'];
  const isModuleAllowed = allowedModules.includes(activeModule);
  const menuSections = [{
    category: 'BOSHQARUV',
    items: [{
      key: 'dashboard',
      label: 'Boshqaruv paneli',
      icon: LayoutDashboard
    }, {
      key: 'leads',
      label: 'Lidlar',
      icon: UserPlus,
      badge: db.leads.filter(l => l.stage === 'Yangi murojaat').length
    }, {
      key: 'students',
      label: 'O‘quvchilar',
      icon: Users,
      badge: db.students.filter(s => s.status === 'Faol').length
    }]
  }, {
    category: 'TA’LIM',
    items: [{
      key: 'courses',
      label: 'Kurslar',
      icon: BookOpen
    }, {
      key: 'groups',
      label: 'Guruhlar',
      icon: Layers
    }, {
      key: 'schedule',
      label: 'Dars jadvali',
      icon: Calendar
    }, {
      key: 'attendance',
      label: 'Davomat & QR',
      icon: QrCode
    }, {
      key: 'homework',
      label: 'Uyga vazifalar',
      icon: FileText
    }, {
      key: 'exams',
      label: 'Imtihonlar',
      icon: CheckSquare
    }, {
      key: 'rating',
      label: 'Reyting',
      icon: Award
    }, {
      key: 'certificates',
      label: 'Sertifikatlar',
      icon: GraduationCap
    }]
  }, {
    category: 'BIZNES',
    items: [{
      key: 'finance',
      label: currentUser.role === 'student' ? 'Onlayn To‘lov' : 'Moliya',
      icon: DollarSign
    }, {
      key: 'employees',
      label: 'Xodimlar',
      icon: Briefcase
    }, {
      key: 'kpi',
      label: 'KPI Tizimi',
      icon: TrendingUp
    }, {
      key: 'tasks',
      label: 'Vazifalar',
      icon: FolderKanban,
      badge: db.tasks.filter(t => t.stage !== 'Bajarildi').length
    }, {
      key: 'reports',
      label: 'Hisobotlar',
      icon: BarChart3
    }]
  }, {
    category: 'TIZIM',
    items: [{
      key: 'notifications',
      label: 'Xabarnomalar & SMS',
      icon: Bell,
      badge: db.notifications.filter(n => !n.isRead).length
    }, {
      key: 'audit',
      label: 'Audit log',
      icon: Shield
    }, {
      key: 'settings',
      label: 'Sozlamalar',
      icon: Settings
    }]
  }];
  const currentModuleTitle = menuSections.flatMap(s => s.items).find(i => i.key === activeModule)?.label || 'Boshqaruv paneli';
  return React.createElement(ErrorBoundary, null, React.createElement("div", {
    className: darkMode ? 'dark' : ''
  }, React.createElement("div", {
    className: "min-h-screen bg-[#F8FAFC] dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F8FAFC] flex font-sans"
  }, mobileMenuOpen && React.createElement("div", {
    onClick: () => setMobileMenuOpen(false),
    className: "fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-sm lg:hidden"
  }), React.createElement("aside", {
    className: `fixed lg:static inset-y-0 left-0 z-50 flex flex-col bg-white dark:bg-[#111827] border-r border-[#E2E8F0] dark:border-[#334155] transition-all duration-200 ${sidebarCollapsed ? 'w-[72px]' : 'w-[250px]'} ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`
  }, React.createElement("div", {
    className: "h-16 px-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#334155]"
  }, React.createElement("div", {
    className: "flex items-center gap-2.5 overflow-hidden"
  }, React.createElement("div", {
    className: "w-9 h-9 rounded-xl bg-[#6366F1] text-white font-black flex items-center justify-center shrink-0 shadow-sm"
  }, db.settings.logoText || 'ITA'), !sidebarCollapsed && React.createElement("div", {
    className: "truncate"
  }, React.createElement("div", {
    className: "font-extrabold text-sm tracking-tight text-slate-900 dark:text-white truncate"
  }, db.settings.academyName), React.createElement("div", {
    className: "text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold"
  }, "CRM + LMS v1.0"))), React.createElement("button", {
    type: "button",
    onClick: () => setSidebarCollapsed(!sidebarCollapsed),
    "aria-label": "Sidebar yig\u2018ish",
    className: "hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
  }, sidebarCollapsed ? React.createElement(ChevronRight, {
    className: "w-4 h-4"
  }) : React.createElement(ChevronLeft, {
    className: "w-4 h-4"
  }))), React.createElement("nav", {
    className: "flex-1 overflow-y-auto py-3 px-2.5 space-y-4"
  }, menuSections.map(section => {
    const visibleItems = section.items.filter(item => allowedModules.includes(item.key));
    if (visibleItems.length === 0) return null;
    return React.createElement("div", {
      key: section.category
    }, !sidebarCollapsed && React.createElement("div", {
      className: "px-2.5 mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500"
    }, section.category), React.createElement("div", {
      className: "space-y-1"
    }, visibleItems.map(item => {
      const IconComp = item.icon;
      const isActive = activeModule === item.key;
      return React.createElement("button", {
        key: item.key,
        type: "button",
        onClick: () => {
          setActiveModule(item.key);
          setMobileMenuOpen(false);
        },
        title: sidebarCollapsed ? item.label : undefined,
        className: `w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all ${isActive ? 'bg-[#6366F1] text-white shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'}`
      }, React.createElement("div", {
        className: "flex items-center gap-2.5 truncate"
      }, IconComp ? React.createElement(IconComp, {
        className: "w-4 h-4 shrink-0"
      }) : null, !sidebarCollapsed && React.createElement("span", {
        className: "truncate"
      }, item.label)), !sidebarCollapsed && item.badge !== undefined && item.badge > 0 && React.createElement("span", {
        className: `px-1.5 py-0.5 rounded-full text-[10px] font-bold ${isActive ? 'bg-white/20 text-white' : 'bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-300'}`
      }, item.badge));
    })));
  })), React.createElement("div", {
    className: "p-3 border-t border-[#E2E8F0] dark:border-[#334155]"
  }, !sidebarCollapsed ? React.createElement("div", {
    className: "p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between text-xs"
  }, React.createElement("div", {
    className: "truncate"
  }, React.createElement("div", {
    className: "font-bold text-slate-900 dark:text-white truncate"
  }, currentUser.fullName), React.createElement("div", {
    className: "text-[10px] text-indigo-600 dark:text-indigo-400 font-bold uppercase"
  }, "Rol: ", currentUser.role)), React.createElement("button", {
    type: "button",
    onClick: handleLogout,
    title: "Tizimdan chiqish",
    className: "p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50"
  }, React.createElement(LogOut, {
    className: "w-4 h-4"
  }))) : React.createElement("button", {
    type: "button",
    onClick: handleLogout,
    title: "Tizimdan chiqish",
    className: "w-full p-2 rounded-xl text-rose-500 hover:bg-rose-50 flex justify-center"
  }, React.createElement(LogOut, {
    className: "w-4 h-4"
  })))), React.createElement("div", {
    className: "flex-1 flex flex-col min-w-0"
  }, React.createElement("header", {
    className: "h-16 bg-white dark:bg-[#1E293B] border-b border-[#E2E8F0] dark:border-[#334155] px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-30"
  }, React.createElement("div", {
    className: "flex items-center gap-3"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setMobileMenuOpen(true),
    "aria-label": "Menyuni ochish",
    className: "lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
  }, React.createElement(Menu, {
    className: "w-5 h-5"
  })), React.createElement("div", {
    className: "flex items-center gap-1.5 text-xs"
  }, React.createElement("span", {
    className: "text-slate-400 hidden sm:inline"
  }, "IT Academy CRM"), React.createElement("span", {
    className: "text-slate-300 hidden sm:inline"
  }, "/"), React.createElement("span", {
    className: "font-extrabold text-sm text-slate-900 dark:text-white"
  }, currentModuleTitle))), React.createElement("div", {
    className: "flex items-center gap-2"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setIsSearchOpen(true),
    className: "inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-500 hover:border-indigo-400"
  }, React.createElement(Search, {
    className: "w-3.5 h-3.5"
  }), React.createElement("span", {
    className: "hidden md:inline"
  }, "Global qidiruv..."), React.createElement("kbd", {
    className: "hidden sm:inline px-1.5 py-0.5 text-[10px] rounded bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 font-mono"
  }, "Ctrl+K")), React.createElement("select", {
    "aria-label": "Demo rolni almashtirish",
    value: currentUser.username,
    onChange: e => {
      const u = db.users.find(x => x.username === e.target.value);
      if (u) handleLogin(u);
    },
    className: "px-2.5 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold"
  }, db.users.map(u => React.createElement("option", {
    key: u.id,
    value: u.username
  }, "Rol: ", u.role.toUpperCase()))), (currentUser.role === 'director' || currentUser.role === 'admin') && React.createElement("div", {
    className: "relative"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setQuickAddOpen(!quickAddOpen),
    className: "inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#6366F1] hover:bg-[#4F46E5] text-white text-xs font-bold shadow-sm"
  }, React.createElement(Plus, {
    className: "w-3.5 h-3.5"
  }), React.createElement("span", {
    className: "hidden sm:inline"
  }, "Tezkor")), quickAddOpen && React.createElement("div", {
    className: "absolute right-0 mt-2 w-48 bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 py-1.5 z-50 text-xs"
  }, React.createElement("button", {
    type: "button",
    onClick: () => {
      setActiveModule('leads');
      setQuickAddOpen(false);
    },
    className: "w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-2"
  }, React.createElement(UserPlus, {
    className: "w-3.5 h-3.5 text-indigo-600"
  }), " + Yangi lid qo\u2018shish"), React.createElement("button", {
    type: "button",
    onClick: () => {
      setActiveModule('students');
      setQuickAddOpen(false);
    },
    className: "w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-2"
  }, React.createElement(Users, {
    className: "w-3.5 h-3.5 text-emerald-600"
  }), " + Yangi o\u2018quvchi"), React.createElement("button", {
    type: "button",
    onClick: () => {
      setActiveModule('finance');
      setQuickAddOpen(false);
    },
    className: "w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-2"
  }, React.createElement(DollarSign, {
    className: "w-3.5 h-3.5 text-amber-600"
  }), " + To\u2018lov qabul qilish"), React.createElement("button", {
    type: "button",
    onClick: () => {
      setActiveModule('schedule');
      setQuickAddOpen(false);
    },
    className: "w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-2"
  }, React.createElement(Calendar, {
    className: "w-3.5 h-3.5 text-sky-600"
  }), " + Yangi dars jadvali"))), React.createElement("button", {
    type: "button",
    onClick: toggleTheme,
    "aria-label": "Mavzuni o\u2018zgartirish",
    className: "p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
  }, darkMode ? React.createElement(Sun, {
    className: "w-4 h-4 text-amber-400"
  }) : React.createElement(Moon, {
    className: "w-4 h-4"
  })), React.createElement("button", {
    type: "button",
    onClick: () => setActiveModule('notifications'),
    "aria-label": "Bildirishnomalar",
    className: "relative p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
  }, React.createElement(Bell, {
    className: "w-4 h-4"
  }), db.notifications.filter(n => !n.isRead).length > 0 && React.createElement("span", {
    className: "absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center"
  }, db.notifications.filter(n => !n.isRead).length)), React.createElement("div", {
    className: "relative"
  }, React.createElement("button", {
    type: "button",
    onClick: () => setProfileMenuOpen(!profileMenuOpen),
    className: "flex items-center gap-2 p-1 pr-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
  }, React.createElement("div", {
    className: "w-7 h-7 rounded-lg bg-indigo-600 text-white font-bold text-xs flex items-center justify-center"
  }, currentUser.avatar), React.createElement("span", {
    className: "hidden md:inline text-xs font-bold"
  }, currentUser.fullName.split(' ')[0]), React.createElement(ChevronDown, {
    className: "w-3.5 h-3.5 text-slate-400"
  })), profileMenuOpen && React.createElement("div", {
    className: "absolute right-0 mt-2 w-56 bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-2 z-50 text-xs space-y-1"
  }, React.createElement("div", {
    className: "px-3 py-2 border-b border-slate-100 dark:border-slate-700"
  }, React.createElement("div", {
    className: "font-bold text-slate-900 dark:text-white"
  }, currentUser.fullName), React.createElement("div", {
    className: "text-slate-400"
  }, currentUser.email)), allowedModules.includes('settings') && React.createElement("button", {
    type: "button",
    onClick: () => {
      setActiveModule('settings');
      setProfileMenuOpen(false);
    },
    className: "w-full text-left px-3 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-2"
  }, React.createElement(Settings, {
    className: "w-3.5 h-3.5"
  }), " Tizim sozlamalari"), React.createElement("button", {
    type: "button",
    onClick: handleLogout,
    className: "w-full text-left px-3 py-2 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 font-semibold flex items-center gap-2"
  }, React.createElement(LogOut, {
    className: "w-3.5 h-3.5"
  }), " Tizimdan chiqish"))))), toast && React.createElement("div", {
    className: "fixed bottom-5 right-5 z-50 max-w-md animate-in fade-in slide-in-from-bottom-4"
  }, React.createElement("div", {
    className: `px-4 py-3 rounded-2xl shadow-xl border flex items-center gap-2.5 text-xs font-semibold ${toast.type === 'error' ? 'bg-rose-600 text-white border-rose-500' : toast.type === 'info' ? 'bg-slate-900 text-white border-slate-700' : 'bg-emerald-600 text-white border-emerald-500'}`
  }, toast.type === 'error' ? React.createElement(AlertTriangle, {
    className: "w-4 h-4 shrink-0"
  }) : React.createElement(CheckCircle2, {
    className: "w-4 h-4 shrink-0"
  }), React.createElement("span", null, toast.msg), React.createElement("button", {
    type: "button",
    onClick: () => setToast(null),
    className: "ml-2 opacity-75 hover:opacity-100"
  }, React.createElement(X, {
    className: "w-3.5 h-3.5"
  })))), React.createElement("main", {
    className: "flex-1 p-4 sm:p-6 overflow-y-auto"
  }, !isModuleAllowed ? React.createElement("div", {
    className: "max-w-md mx-auto my-12 bg-white dark:bg-slate-800 p-8 rounded-3xl border border-rose-200 dark:border-rose-900 text-center space-y-4 shadow-lg"
  }, React.createElement("div", {
    className: "w-14 h-14 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto"
  }, React.createElement(Lock, {
    className: "w-7 h-7"
  })), React.createElement("h2", {
    className: "text-lg font-extrabold text-slate-900 dark:text-white"
  }, "Kirish Taqiqlangan (Access Denied)"), React.createElement("p", {
    className: "text-xs text-slate-500 dark:text-slate-400"
  }, "Sizning joriy rolingiz (", React.createElement("strong", null, currentUser.role.toUpperCase()), ") ushbu modulga kirish huquqiga ega emas."), React.createElement("button", {
    type: "button",
    onClick: () => setActiveModule('dashboard'),
    className: "px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
  }, "Boshqaruv paneliga qaytish")) : React.createElement(React.Fragment, null, activeModule === 'dashboard' && React.createElement(DashboardView, {
    db: db,
    currentUser: currentUser,
    onNavigate: mod => setActiveModule(mod)
  }), activeModule === 'leads' && React.createElement(LeadsView, {
    db: db,
    onUpdateDB: handleUpdateDB,
    showToast: showToast
  }), activeModule === 'students' && React.createElement(StudentsView, {
    db: db,
    currentUser: currentUser,
    onUpdateDB: handleUpdateDB,
    showToast: showToast,
    onOpenPdf: setPdfDoc,
    onNavigate: setActiveModule
  }), activeModule === 'courses' && React.createElement(CoursesView, {
    db: db,
    currentUser: currentUser,
    onUpdateDB: handleUpdateDB,
    showToast: showToast
  }), activeModule === 'groups' && React.createElement(GroupsView, {
    db: db,
    currentUser: currentUser,
    onUpdateDB: handleUpdateDB,
    showToast: showToast
  }), activeModule === 'schedule' && React.createElement(ScheduleAndRoomsView, {
    db: db,
    currentUser: currentUser,
    onUpdateDB: handleUpdateDB,
    showToast: showToast
  }), activeModule === 'attendance' && React.createElement(AttendanceAndQRView, {
    db: db,
    currentUser: currentUser,
    onUpdateDB: handleUpdateDB,
    showToast: showToast
  }), activeModule === 'homework' && React.createElement(HomeworkView, {
    db: db,
    currentUser: currentUser,
    onUpdateDB: handleUpdateDB,
    showToast: showToast
  }), activeModule === 'exams' && React.createElement(ExamsView, {
    db: db,
    currentUser: currentUser,
    onUpdateDB: handleUpdateDB,
    showToast: showToast
  }), activeModule === 'rating' && React.createElement(RatingView, {
    db: db,
    currentUser: currentUser
  }), activeModule === 'certificates' && React.createElement(CertificatesView, {
    db: db,
    currentUser: currentUser,
    onUpdateDB: handleUpdateDB,
    showToast: showToast,
    onOpenPdf: setPdfDoc
  }), activeModule === 'finance' && React.createElement(FinanceView, {
    db: db,
    currentUser: currentUser,
    onUpdateDB: handleUpdateDB,
    showToast: showToast,
    onOpenPdf: setPdfDoc
  }), activeModule === 'employees' && React.createElement(EmployeesAndTeachersView, {
    db: db,
    currentUser: currentUser,
    onUpdateDB: handleUpdateDB,
    showToast: showToast
  }), activeModule === 'kpi' && React.createElement(KPIView, {
    db: db,
    currentUser: currentUser,
    onUpdateDB: handleUpdateDB,
    showToast: showToast
  }), activeModule === 'tasks' && React.createElement(TasksView, {
    db: db,
    currentUser: currentUser,
    onUpdateDB: handleUpdateDB,
    showToast: showToast
  }), activeModule === 'reports' && React.createElement(ReportsView, {
    db: db,
    currentUser: currentUser,
    onLogExport: (title, fmt) => handleUpdateDB(prev => prev, {
      action: 'EXPORT',
      module: 'Hisobotlar',
      objectId: title,
      fields: 'format',
      oldVal: '-',
      newVal: `${title} (${fmt})`
    }),
    showToast: showToast,
    onOpenPdf: setPdfDoc
  }), activeModule === 'notifications' && React.createElement(NotificationsTelegramSmsView, {
    db: db,
    currentUser: currentUser,
    onUpdateDB: handleUpdateDB,
    showToast: showToast,
    onNavigate: setActiveModule
  }), activeModule === 'audit' && React.createElement(AuditLogView, {
    db: db
  }), activeModule === 'settings' && React.createElement(SettingsView, {
    db: db,
    currentUser: currentUser,
    onUpdateDB: handleUpdateDB,
    onRestoreFullDB: handleRestoreFullDB,
    showToast: showToast
  })))), React.createElement(GlobalSearchModal, {
    isOpen: isSearchOpen,
    onClose: () => setIsSearchOpen(false),
    db: db,
    currentUser: currentUser,
    onNavigate: setActiveModule
  }), React.createElement(PdfPreviewModal, {
    doc: pdfDoc,
    onClose: () => setPdfDoc(null)
  }))));
}
const rootEl = document.getElementById('root');
if (rootEl) {
  const root = window.ReactDOM.createRoot(rootEl);
  root.render(React.createElement(App));
}