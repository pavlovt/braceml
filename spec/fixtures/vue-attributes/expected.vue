<div v-bind="o" :style="[s, { color: 'red' }]"></div>
<div :class="[c, { on: x }]"></div>
<div class="a" :class="[c, { on: x }]"></div>
<div style="color: red" :style="[s, { top: '0' }]"></div>
<div v-bind="{ ...a, ...b }"></div>
<div v-bind="{ ...a, title: 'x', ...b }" :id="y"></div>
<div class="k" :class="c" v-bind="{ ...a, ...b }" style="color: red" :style="[s, { top: '0' }]"></div>
<div v-bind="{ ...a, ...b }" v-if="ok" v-show="s"></div>
