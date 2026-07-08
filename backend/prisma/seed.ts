import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Create a demo user
  const user = await prisma.user.upsert({
    where: { email: 'demo@example.com' },
    update: {},
    create: {
      email: 'demo@example.com',
      name: 'Demo User',
    },
  });

  // Create a demo workspace
  const workspace = await prisma.workspace.create({
    data: {
      name: 'Demo Sandbox',
      ownerId: user.id,
      files: {
        create: [
          {
            path: 'index.js',
            name: 'index.js',
            content: 'console.log("Hello from the Collaborative Sandbox!");\n\nfunction add(a, b) {\n  return a + b;\n}\n',
          },
          {
            path: 'package.json',
            name: 'package.json',
            content: '{\n  "name": "demo-project",\n  "version": "1.0.0",\n  "scripts": {\n    "start": "node index.js"\n  }\n}\n',
          },
          {
            path: 'main.cpp',
            name: 'main.cpp',
            content: '#include <iostream>\n\nint main() {\n    std::cout << "Hello from C++ in the Sandbox!" << std::endl;\n    return 0;\n}\n',
          },
          {
            path: 'script.py',
            name: 'script.py',
            content: 'print("Hello from Python in the Sandbox!")\n',
          }
        ]
      }
    }
  });

  console.log('Seeded database with User:', user.id);
  console.log('Seeded database with Workspace:', workspace.id);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
