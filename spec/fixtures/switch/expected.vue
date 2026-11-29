<p v-if="(status) === ('loading')">Loading</p>
<p v-else-if="(status) === ('error') || (status) === ('offline')" class="error">Try again</p>
<p v-else>Done</p>
<svg viewBox="0 0 10 10">
  <switch>
    <text systemLanguage="en">Hello</text>
  </switch>
</svg>
