<p :class="'a'">String</p>
<p :class="on && 'b'">Falsy dropped</p>
<p :class="{ active: on, 'is-off': !on }">Object</p>
<p :class="['a', [on && 'b', { c: on }]]">Nested</p>
<p class="card" :class="on && 'b'">Falsy with a selector class</p>
<p class="card" :class="{ active: on }">Object with a selector class</p>
<p class="card" :class="['a', ['b']]">Nested with a selector class</p>
<p class="card" :class="[['a'], { active: on }]">With a directive</p>
