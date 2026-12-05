<template v-if="user">
  <h2>{{ user.name }}</h2>
  <p>{{ user.email }}</p>
</template>
<p v-else>Signed out</p>
<ul>
  <template v-for="([id, label], i) in rows">
    <li>{{ i }}: {{ label }}</li>
    <li class="sep"></li>
  </template>
  <li v-if="!(typeof rows === 'number' ? rows : Object(rows).length ?? Object(rows).size ?? Object.keys(Object(rows)).length)">No rows</li>
</ul>
<section :key="route" class="page" v-html="content"></section>
<component class="box" :is="tag">Dynamic</component>
<label><input type="checkbox" v-model="agreed"> I agree</label>
