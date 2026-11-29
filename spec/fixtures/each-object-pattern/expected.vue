<ul>
  <li v-for="({ id, name }) in items" :key="id">{{ name }}</li>
  <li v-for="({ id, tags: [first] }, i) in items">{{ i }}: {{ first }}</li>
  <li v-if="!items?.length">None</li>
</ul>
