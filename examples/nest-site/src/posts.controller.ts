import { Controller, Get, NotFoundException, Param, Render } from '@nestjs/common';
import { posts } from './posts.js';

@Controller()
export class PostsController {
  @Get()
  @Render('home')
  home() {
    return { posts };
  }

  @Get('posts/:slug')
  @Render('post')
  post(@Param('slug') slug: string) {
    const post = posts.find((p) => p.slug === slug);
    if (!post) throw new NotFoundException();
    return { post };
  }
}
