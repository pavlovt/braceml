<ul>
  <li v-for="({ id, name }) in items" :key="id">{{ name }}</li>
  <template v-for="$each in [(v => (a => a.length ? a : v)([].concat(Array.from(Object(v).length >= 0 || Object(v).size >= 0 ? [] : Object(v)))))(items)]">
    <li v-for="({ id, tags: [first] }, i) in $each">{{ i }}: {{ first }}</li>
    <li v-if="!(typeof $each === 'number' ? $each : Object($each).length ?? Object($each).size ?? Object.keys(Object($each)).length)">None</li>
  </template>
</ul>
