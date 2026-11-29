<section class="card">
  {@render children()}
  <footer>
    {@render footer()}
  </footer>
  <ul>
    {#each items as item}
      {@render row(item)}
    {/each}
  </ul>
</section>
