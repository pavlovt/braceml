<p class="status">
  {#if signedIn}
    Signed in as <strong>{user}</strong>.
  {:else}
    <span>Guest</span>
    <span>!</span>
  {/if}
</p>
<p class="tags">
  {#each tags as tag, i (tag)}
    {tag}{#if i < tags.length - 1}, {/if}
  {/each}
</p>
{#if (level) === ('warn')}
  <b>Warning</b>: check the input
{:else}
  All good
{/if}
