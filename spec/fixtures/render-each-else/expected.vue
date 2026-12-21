<ul>
  <template v-for="$each in [(v => (a => a.length ? a : v)([].concat(Array.from(Object(v).length >= 0 || Object(v).size >= 0 ? [] : Object(v)))))(rows)]">
    <li v-for="(row, i) in $each" :key="row.id">{{ i }}: {{ row.label }}</li>
    <li v-if="!(typeof $each === 'number' ? $each : Object($each).length ?? Object($each).size ?? Object.keys(Object($each)).length)" class="empty">Nothing</li>
  </template>
</ul>
<template v-for="group in groups">
  <h2>{{ group.title }}</h2>
  <p v-for="item in group.items">{{ item }}</p>
</template>
