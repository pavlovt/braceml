<p class="status">
  <template v-if="signedIn">
    Signed in as <strong>{{ user }}</strong>.
  </template>
  <template v-else>
    <span>Guest</span>
    <span>!</span>
  </template>
</p>
<p class="tags">
  <template v-for="(tag, i) in tags" :key="tag">
    {{ tag }}<template v-if="i < tags.length - 1">, </template>
  </template>
</p>
<template v-if="(level) === ('warn')">
  <b>Warning</b>: check the input
</template>
<template v-else>
  All good
</template>
