<ul>
  <li v-for="({ id, name }) in items" :key="id">{{ name }}</li>
  <li v-for="({ id, tags: [first] }, i) in items">{{ i }}: {{ first }}</li>
  <li v-if="!(typeof items === 'number' ? items : Object(items).length ?? Object(items).size ?? Object.keys(Object(items)).length)">None</li>
</ul>
