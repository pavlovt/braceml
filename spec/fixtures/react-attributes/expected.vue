<form id="signup" class="card wide" @submit="save" @dblclick="zoom">
  <label :class="`muted ${tone}`" for="email">Email</label>
  <input id="email" :class="{ error: failed }" style="color: red; --gap: 2px" :style="{ width: `${width}px` }" tabindex="1" maxlength="40" readonly ref="field" data-kind="a" v-bind="rest">
  <a :class="linkClass" :href="`/users/${user.id}`">Profile</a>
  <svg viewBox="0 0 10 10">
    <path stroke-width="2" d="M0 0" />
  </svg>
  <my-chart some-option="1"></my-chart>
  <Card class="big" @click="open" title="Hi" />
</form>
