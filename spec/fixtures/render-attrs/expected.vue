<a class="link" :class="{ external: external, muted: !url }" :href="url" :title="`Go to ${label}`">Open {{ label }}</a>
<button :class="['btn', busy && 'busy']" type="button" :disabled="busy">Save</button>
<input type="checkbox" :checked="done">
<p :style="{ color: color, 'font-size': '12px' }">Styled</p>
<div v-bind="attrs">Spread</div>
