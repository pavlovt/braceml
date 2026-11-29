{#snippet row(user, index)}
  <li>{index}: {user.name}</li>
{/snippet}
{#snippet empty()}
  <p>Nothing here</p>
{/snippet}
<ul>
  {#each users as u, i (u.id)}
    {@render row(u, i)}
  {/each}
</ul>
{@render empty()}
<section class="card">
  {@render children()}
</section>
