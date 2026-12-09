import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { ClientsController } from './modules/clients.controller';
import { ProjectsController } from './modules/projects.controller';
import { TransactionsController } from './modules/transactions.controller';
import { EmployeesController } from './modules/employees.controller';

@Module({
  controllers: [
    AppController,
    ClientsController,
    ProjectsController,
    TransactionsController,
    EmployeesController,
  ],
})
export class AppModule {}
