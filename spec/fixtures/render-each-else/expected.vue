<ul>
  <li v-for="(row, i) in rows" :key="row.id">{{ i }}: {{ row.label }}</li>
  <li v-if="!(typeof rows === 'number' ? rows : Object(rows).length ?? Object(rows).size ?? Object.keys(Object(rows)).length)" class="empty">Nothing</li>
</ul>
<template v-for="group in groups">
  <h2>{{ group.title }}</h2>
  <p v-for="item in group.items">{{ item }}</p>
</template>
