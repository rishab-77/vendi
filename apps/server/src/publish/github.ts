import {Octokit} from '@octokit/rest';
import {HttpError} from '../middleware/errorHandler.ts';
export function githubClient(token:string,fullName:string) {
  const [owner,repo]=fullName.split('/');
  const api=new Octokit({auth:token,log:{debug(){},info(){},warn(){},error(){}}});
  return {
    async head(branch:string) {
      try{return (await api.git.getRef({owner,repo,ref:"heads/"+branch})).data.object.sha;}
      catch(e){if((e as {status:number}).status===404)return null;throw e;}
    },
    async pull(branch:string,base:string,title:string,body:string) {
      const find=async()=>(await api.pulls.list({owner,repo,head:owner+':'+branch,base,state:'all',per_page:100})).data.find(p=>p.state==='open'||p.merged_at);
      let existing=await find();
      if(!existing) {
        try {
          const {data}=await api.pulls.create({owner,repo,head:branch,base,title,body});
          return {number:data.number,url:data.html_url};
        }catch(e){
          if((e as {status?:number}).status!==422)throw e;
          existing=await find();
          if(!existing)throw new HttpError(409,'GitHub could not create the PR. Check for no commits between branches or a closed pull request.');
        }
      }
      return {number:existing.number,url:existing.html_url};
    },
    async merge(number:number,sha:string) {
      const {data:pr}=await api.pulls.get({owner,repo,pull_number:number});
      if(pr.merged)return pr.merge_commit_sha;
      try {
        const {data}=await api.pulls.merge({owner,repo,pull_number:number,sha,merge_method:'squash'});
        return data.merged?data.sha:null;
      }catch(e){if([403,405,409,422].includes((e as {status:number}).status))return null;throw e;}
    }
  };
}
