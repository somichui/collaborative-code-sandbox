import Docker from 'dockerode';
import * as tar from 'tar-fs';
import * as path from 'path';

async function buildSandboxImage() {
  const docker = new Docker();
  const backendDir = path.resolve(__dirname, '..');
  
  console.log('Packing Dockerfile from', backendDir);
  const tarStream = tar.pack(backendDir, {
    entries: ['Dockerfile'] 
  });

  console.log('Building image codesandbox-base:latest over Docker socket...');
  
  const stream = await docker.buildImage(tarStream, {
    t: 'codesandbox-base:latest'
  });

  await new Promise((resolve, reject) => {
    docker.modem.followProgress(stream, (err: Error | null, res: any) => {
      if (err) return reject(err);
      resolve(res);
    }, (progress: any) => {
      if (progress.stream) {
        process.stdout.write(progress.stream);
      } else if (progress.status) {
        console.log(progress.status);
      }
    });
  });

  console.log('codesandbox-base:latest successfully built.');
}

buildSandboxImage().catch(err => {
  console.error('Failed to build sandbox image:', err);
  process.exit(1);
});
