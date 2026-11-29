<header class="flex">
  <slot name="languages" />
</header>
<div class="body" v-html="post.body"></div>
<ul>
  <li>
    <slot name="item" v-bind="{ x }" />
  </li>
</ul>
