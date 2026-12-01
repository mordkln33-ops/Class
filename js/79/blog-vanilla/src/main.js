import './style.css'
const userArr = [];
const postArr = [];
const blogApp = document.querySelector('#blogApp');
const commentButton = document.querySelector('#commentButton');
const homeButton = document.querySelector('#homeButton');
let curentUserId = 0;

(async function defaultLoader() {
  const response = await fetch('https://jsonplaceholder.typicode.com/users');
  const result = await response.json();
  result.forEach(p => {
    userArr.push(p);
    createUser(p);
  })
  console.log(userArr)
})();

function createUsers(users) {
  users.forEach(u => {
    createUser(u);
  })
}

homeButton.addEventListener('click', () => {
  blogApp.innerHTML = '';
  createUsers(userArr);
  homeButton.style.display = 'none';
});

commentButton.addEventListener('click', () => {

})

async function postCreator(id) {
  postArr.length = 0;
  blogApp.innerHTML = '';
  console.log(`https://jsonplaceholder.typicode.com/posts?userId=${Number(id)}`);
  const response = await fetch(`https://jsonplaceholder.typicode.com/posts?userId=${Number(id)}`);
  const result = await response.json();
  result.forEach(p => {
    const post = createPost(p);
    postArr.push(post);
  })
  console.log(postArr)
};

async function commentCreator(id) {
  console.log(`https://jsonplaceholder.typicode.com/comments?postId=${Number(id)}`);
  const response = await fetch(`https://jsonplaceholder.typicode.com/comments?postId=${Number(id)}`);
  const result = await response.json();
  result.forEach(c => {
    createComment(c);
  })
};

function createUser(user) {
  const userDiv = document.createElement('div');
  userDiv.className = 'profileDiv';
  const id = Number(user.id);
  const name = document.createElement('h2');
  name.textContent = user.name;
  userDiv.appendChild(name);
  const email = document.createElement('span');
  email.textContent = user.email;
  userDiv.appendChild(email);
  const biz = document.createElement('span');
  biz.textContent = `Business info: ${user.company.name} : ${user.company.bs}. "${user.company.catchPhrase}"`;
  userDiv.appendChild(biz);
  userDiv.addEventListener('click', () => {
    postCreator(id);
    homeButton.style.display = 'block';
    curentUserId = id;
  })
  blogApp.appendChild(userDiv);
}

function createPost(post) {
  const postDiv = document.createElement('div');
  postDiv.className = 'postDiv';
  const id = Number(post.id);
  const name = document.createElement('h2');
  name.textContent = post.title;
  postDiv.appendChild(name);
  const content = document.createElement('p');
  content.textContent = post.body;
  postDiv.appendChild(content);
  postDiv.addEventListener('click', () => {
    createSinglePost(postArr[id - 1]);
    commentCreator(id);
  })
  blogApp.appendChild(postDiv);
  const obj = {
    id: id,
    name: name.innerText,
    content: content.innerText
  }
  return obj;
}

function createComment(comment) {
  const commentDiv = document.createElement('div');
  commentDiv.className = 'commentDiv';
  const name = document.createElement('h3');
  name.textContent = comment.name;
  commentDiv.appendChild(name);
  const email = document.createElement('span');
  email.textContent = comment.email;
  commentDiv.appendChild(email);
  const body = document.createElement('p');
  body.textContent = comment.body;
  commentDiv.appendChild(body);
  blogApp.appendChild(commentDiv);
}

function createSinglePost(post) {
  blogApp.innerHTML = '';
  const postDiv = document.createElement('div');
  postDiv.className = 'postDivS';
  const title = document.createElement('h2');
  title.textContent = post.name;
  postDiv.appendChild(title);
  const content = document.createElement('p');
  content.textContent = post.content;
  postDiv.appendChild(content);
  blogApp.appendChild(postDiv);
  commentButton.style.display = 'block';
}