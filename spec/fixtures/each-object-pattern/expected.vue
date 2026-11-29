<ul>
  <li v-for="({ id, name }) in items" :key="id">{{ name }}</li>
  <li v-for="({ id, tags: [first] }, i) in items">{{ i }}: {{ first }}</li>
  <li v-if="!(typeof items === 'number' ? items : items?.length ?? items?.size ?? Object.keys(items ?? {}).length)">None</li>
</ul>
