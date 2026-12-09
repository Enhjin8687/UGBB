export type Project = {
  id: string;
  name: string;
  client: string;
  status: string;
  date: string;
  amount: string;
};

export type Client = {
  name: string;
  rd: string;
  contact: string;
  phone: string;
  projects: number;
  balance: string;
};

export type Employee = {
  name: string;
  role: string;
  type: string;
  projects: number;
  hours: number;
  payable: string;
};

export const projects: Project[] = [];
export const clients: Client[] = [];
export const employees: Employee[] = [];
