<span class="icon">
  <svg viewBox="0 0 24 24">
    <path d="M4 12h16" />
    <g class="dots">
      {#each points as p}
        <circle cx={p.x} cy={p.y} r="1" />
      {/each}
    </g>
    <g />
    <foreignObject width="24" height="24">
      <div class="label"></div>
    </foreignObject>
  </svg>
</span>
<svg class="empty" />
<span></span>
