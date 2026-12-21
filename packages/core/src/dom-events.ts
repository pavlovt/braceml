/**
 * The names of the events of the DOM, without `on`. In the Vue and Angular targets, `on` + one of them on a component is an
 * event (`onclick={f}` is `@click` and `(click)`); any other `on…` name, such as `online` (`on` + `line`) or `onsave`, is a
 * prop or an input, and `braceml lint` warns about it. Angular's own list (`allKnownEventsOfElement` of its
 * DomElementSchemaRegistry, kept in step by tests/angular-audit.test.ts), Vue's, and the events that neither lists.
 */
export const DOM_EVENTS: ReadonlySet<string> = new Set(
  (
    'abort afterprint animationcancel animationend animationiteration animationstart auxclick beforecopy beforecut ' +
    'beforeinput beforematch beforepaste beforeprint beforetoggle beforeunload beforexrselect begin blur cancel canplay ' +
    'canplaythrough change click close command compositionend compositionstart compositionupdate ' +
    'contentvisibilityautostatechange contextlost contextmenu contextrestored copy cuechange cut dblclick devicemotion ' +
    'deviceorientation drag dragend dragenter dragleave dragover dragstart drop durationchange emptied encrypted end ended ' +
    'enterpictureinpicture error focus focusin focusout formdata fullscreenchange fullscreenerror gamepadconnected ' +
    'gamepaddisconnected gotpointercapture hashchange input invalid keydown keypress keyup languagechange ' +
    'leavepictureinpicture load loadeddata loadedmetadata loadend loadstart location lostpointercapture message ' +
    'messageerror mousedown mouseenter mouseleave mousemove mouseout mouseover mouseup mousewheel mozfullscreenchange ' +
    'mozfullscreenerror mozpointerlockchange mozpointerlockerror offline online orientationchange pagehide pageshow paste ' +
    'pause play playing pointercancel pointerdown pointerenter pointerleave pointerlockchange pointerlockerror pointermove ' +
    'pointerout pointerover pointerrawupdate pointerup popstate progress promptaction promptdismiss ratechange ' +
    'readystatechange rejectionhandled repeat reset resize scroll scrollend search securitypolicyviolation seeked seeking ' +
    'select selectionchange selectstart slotchange stalled storage submit suspend timeupdate toggle touchcancel touchend ' +
    'touchmove touchstart transitioncancel transitionend transitionrun transitionstart unhandledrejection unload ' +
    'validationstatuschange visibilitychange volumechange waiting waitingforkey webglcontextcreationerror webglcontextlost ' +
    'webglcontextrestored webkitanimationend webkitanimationiteration webkitanimationstart webkitfullscreenchange ' +
    'webkitfullscreenerror webkittransitionend wheel'
  ).split(' '),
);
