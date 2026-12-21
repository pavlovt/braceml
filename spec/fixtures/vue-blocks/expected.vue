<template v-if="user">
  <h2>{{ user.name }}</h2>
  <p>{{ user.email }}</p>
</template>
<p v-else>Signed out</p>
<ul>
  <template v-for="$each in [(v => (a => a.length ? a : v)([].concat(Array.from(Object(v).length >= 0 || Object(v).size >= 0 ? [] : Object(v)))))(rows)]">
    <template v-for="([id, label], i) in $each">
      <li>{{ i }}: {{ label }}</li>
      <li class="sep"></li>
    </template>
    <li v-if="!(typeof $each === 'number' ? $each : Object($each).length ?? Object($each).size ?? Object.keys(Object($each)).length)">No rows</li>
  </template>
</ul>
<section :key="route" class="page" v-html="content"></section>
<component class="box" :is="tag">Dynamic</component>
<label><input type="checkbox" v-model="agreed"> I agree</label>
