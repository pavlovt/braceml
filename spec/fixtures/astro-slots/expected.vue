<section class="card">
  <slot />
  <footer>
    <slot name="footer" />
  </footer>
  <ul>
    <template v-for="item in items">
      <slot name="row" v-bind="{ item }" />
    </template>
  </ul>
</section>
