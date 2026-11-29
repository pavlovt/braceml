{#if user}
  <h2>{user.name}</h2>
  <p>{user.email}</p>
{:else}
  <p>Signed out</p>
{/if}
<ul>
  {#each rows as [id, label], i}
    <li>{i}: {label}</li>
    <li class="sep"></li>
  {:else}
    <li>No rows</li>
  {/each}
</ul>
{#key route}
  <section class="page">
    {@html content}
  </section>
{/key}
<svelte:element class="box" this={tag}>Dynamic</svelte:element>
<label><input type="checkbox" bind:checked={agreed}> I agree</label>
