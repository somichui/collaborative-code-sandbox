import Docker from 'dockerode';
import { Duplex } from 'stream';

export class DockerRunner {
  private docker: Docker;

  constructor() {
    this.docker = new Docker(); 
  }

  async verifyImageExists(image: string = 'codesandbox-base:latest'): Promise<void> {
    try {
      await this.docker.getImage(image).inspect();
    } catch (err) {
      throw new Error(`Base image ${image} not found. Please run 'npm run build:sandbox' first.`);
    }
  }

  async createSandbox(image: string = 'codesandbox-base:latest'): Promise<string> {
    const container = await this.docker.createContainer({
      Image: image,
      Cmd: ['/bin/sh'],
      Tty: true,
      OpenStdin: true,
      StdinOnce: false,
      User: 'node',
      WorkingDir: '/workspace',
      Env: ['TMPDIR=/workspace'],
      HostConfig: {
        NetworkMode: 'none', 
        Memory: 268435456,
        MemorySwap: 268435456, 
        CpuPeriod: 100000,
        CpuQuota: 50000, 
        PidsLimit: 50, 
        CapDrop: ['ALL'], 
        SecurityOpt: ['no-new-privileges'], 
        ReadonlyRootfs: true, 
        Tmpfs: { '/workspace': 'rw,exec,size=65536k,uid=1000,gid=1000' }
      }
    });

    await container.start();
    return container.id;
  }

  async attachTTY(containerId: string): Promise<Duplex> {
    const container = this.docker.getContainer(containerId);
    const stream = await container.attach({
      stream: true,
      stdin: true,
      stdout: true,
      stderr: true,
    });
    return stream as unknown as Duplex; 
  }

  async resizeTTY(containerId: string, h: number, w: number): Promise<void> {
    try {
      const container = this.docker.getContainer(containerId);
      await container.resize({ h, w });
    } catch (err) {
      console.error(`Failed to resize container ${containerId}:`, err);
    }
  }

  async reapContainer(containerId: string): Promise<void> {
    try {
      const container = this.docker.getContainer(containerId);
      await container.stop({ t: 2 });
      await container.remove({ force: true });
    } catch (err) {
      console.error(`Failed to reap container ${containerId}:`, err);
    }
  }
}
