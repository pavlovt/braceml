<p class={['a']}>String</p>
<p class={[on && 'b']}>Falsy dropped</p>
<p class={[{ active: on, 'is-off': !on }]}>Object</p>
<p class={[['a', [on && 'b', { c: on }]]]}>Nested</p>
<p class={['card', on && 'b']}>Falsy with a selector class</p>
<p class={['card', { active: on }]}>Object with a selector class</p>
<p class={['card', ['a', ['b']]]}>Nested with a selector class</p>
<p class={['card', ['a']]} class:active={on}>With a directive</p>
