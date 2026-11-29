<a class="link" :class="[`kind-${kind}`, { active: on }]" :style="{ color: color }" :href="`/users/${id}`" :title="name" :aria-label="`Open ${name}`">Go</a>
<input :disabled="busy" value="x">
<svg viewBox="0 0 4 4">
  <circle :cx="x" :cy="y" r="2" />
</svg>
<p>Sum: {{ a + b }}, {{ x ? '}' : '{' }}</p>
