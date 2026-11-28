{#if (status) === ('loading')}
  <p>Loading</p>
{:else if (status) === ('error') || (status) === ('offline')}
  <p class="error">Try again</p>
{:else}
  <p>Done</p>
{/if}
<svg viewBox="0 0 10 10">
  <switch>
    <text systemLanguage="en">Hello</text>
  </switch>
</svg>
