<ul>
  <template v-for="$each in [(v => (a => a.length ? a : v)([].concat(Array.from(Object(v).length >= 0 || Object(v).size >= 0 ? [] : Object(v)))))(users)]">
    <li v-for="(user, i) in $each" :key="user.id" :class="{ active: user.selected }">{{ i + 1 }}. {{ user.name }}</li>
    <li v-if="!(typeof $each === 'number' ? $each : Object($each).length ?? Object($each).size ?? Object.keys(Object($each)).length)">Empty</li>
  </template>
</ul>
