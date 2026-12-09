import { Controller, Get, Param } from '@nestjs/common';

const projects: Array<{ id: string; name: string; status: string; budget: number }> = [];

@Controller('projects')
export class ProjectsController {
  @Get()
  findAll() {
    return projects;
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return projects.find((project) => project.id === id) ?? { error: 'Ажил олдсонгүй' };
  }
}
