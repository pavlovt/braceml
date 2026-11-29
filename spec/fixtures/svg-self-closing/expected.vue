<span class="icon">
  <svg viewBox="0 0 24 24">
    <path d="M4 12h16" />
    <g class="dots">
      <circle v-for="p in points" :cx="p.x" :cy="p.y" r="1" />
    </g>
    <g />
    <foreignObject width="24" height="24">
      <div class="label"></div>
    </foreignObject>
  </svg>
</span>
<svg class="empty" />
<span></span>
