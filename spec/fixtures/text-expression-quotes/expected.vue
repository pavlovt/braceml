<code>{{ a ? `x` : '' }}</code>
<p>{{ ok ? "yes" : "no" }}</p>
<p :class='`a ${on ? "b" : "c"}`'>{{ n }} item{{ n === 1 ? '' : 's' }}</p>
<p>Don't {{ name }}</p>
