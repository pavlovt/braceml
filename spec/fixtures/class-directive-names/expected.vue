<div class="w-1/2" :class="{ 'w-1/2': x, 'md:flex': y, on: z, 'is-active': q }">Selector class</div>
<p :class="{ 'w-1/2': x, on: z }">No static class</p>
<p :class="[`card ${kind}`, { 'w-1/2': x }]">Static class with an expression</p>
<p :class="[['a', { b: y }], { 'w-1/2': x, 'hover:bg-red-500/50': y }]">A class expression</p>
<p class="card" :class="[y && 'b', { 'w-1/2': x }]">Selector class and a class expression</p>
