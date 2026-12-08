<section>
  <h2>Hello {{ user.name }}</h2>
  <p><a :href="`/u/${user.id}`" :title="`About ${user.name}`">Your profile</a> has {{ count > 1 ? 'many' : 'one' }} | <strong>{{ count }}</strong> posts.</p>
  <table>
    <thead>
      <tr>
        <th>{{ user.name }}</th>
        <th>{{ a || b }}</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>{{ count }}</td>
        <td>x</td>
      </tr>
    </tbody>
  </table>
</section>
